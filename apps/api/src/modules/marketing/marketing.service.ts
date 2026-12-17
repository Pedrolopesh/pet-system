import { createHash } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Cron } from '@nestjs/schedule';
import {
  DEFAULT_MARKETING_CONSENT,
  ERROR_CODES,
  type MarketingList,
  type MarketingPhotoPolicy,
  type MarketingPost,
  type MarketingPostCreate,
  type MarketingPostUpdate,
  type MarketingSchedule,
  PLAN_LIMITS,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { notFound } from '../../common/not-found.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PlansService } from '../account/plans.service.js';
import { type UploadedImage } from '../brand/brand.service.js';
import { BrandStorage } from '../brand/brand-storage.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MarketingArtService } from './marketing-art.service.js';
import { MarketingPhotoError, processMarketingPhoto } from './marketing-photo.js';
import { marketingTemplate } from './marketing-templates.js';

/** Pasta da foto e da arte do post no bucket de mídia: shops/{shopId}/marketing/. */
export const marketingFolder = (shopId: string): string => `shops/${shopId}/marketing/`;

const SELECT = {
  id: true,
  type: true,
  status: true,
  headline: true,
  text: true,
  caption: true,
  consentNote: true,
  photoUrl: true,
  artUrl: true,
  scheduledAt: true,
  publishedAt: true,
  updatedAt: true,
} satisfies Prisma.MarketingPostSelect;

export type MarketingPostRow = Prisma.MarketingPostGetPayload<{ select: typeof SELECT }>;

const invalidImage = (message: string): AppError =>
  new AppError(400, ERROR_CODES.INVALID_IMAGE, message);

const unavailable = (): AppError =>
  new AppError(
    503,
    ERROR_CODES.STORAGE_UNAVAILABLE,
    'Não foi possível guardar a imagem agora. Tente de novo em alguns minutos',
  );

const previewMismatch = (): AppError =>
  new AppError(
    409,
    ERROR_CODES.INVALID_STATUS,
    'O preview mudou desde que você abriu. Veja a prévia de novo antes de agendar',
  );

const badSchedule = (): AppError =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Escolha uma hora no futuro');

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : 'desconhecido';

/**
 * Marketing da creche (PET-16): montar posts a partir dos modelos prontos, gerar a arte no
 * servidor com a marca da creche (PET-2), exportar (baixar a imagem e copiar a legenda), marcar
 * como publicado e agendar com preview confirmado. Sem IA e sem chamada à Meta na V1.
 */
@Injectable()
export class MarketingService {
  private readonly logger = new Logger('Marketing');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BrandStorage) private readonly storage: BrandStorage,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(PlansService) private readonly plans: PlansService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(MarketingArtService) private readonly art: MarketingArtService,
  ) {}

  /** O upload de foto está ligado? Sem bucket configurado, está desligado. */
  photoPolicy(shopId: string): MarketingPhotoPolicy {
    return { enabled: this.storage.ready, allowedPrefix: marketingFolder(shopId) };
  }

  async list(p: Principal): Promise<MarketingList> {
    await this.assertPlan(p.shopId);
    const [posts, readyCount] = await Promise.all([
      this.prisma.marketingPost.findMany({
        where: { shopId: p.shopId },
        orderBy: { updatedAt: 'desc' },
        take: 100,
        select: SELECT,
      }),
      this.prisma.marketingPost.count({ where: { shopId: p.shopId, status: 'pronto' } }),
    ]);
    return {
      posts: posts.map((row) => this.toPost(row, p.shopId)),
      scheduled: posts
        .filter((row) => row.status === 'agendado' && row.scheduledAt)
        .map((row) => row.id),
      readyCount,
    };
  }

  async create(p: Principal, input: MarketingPostCreate): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const template = marketingTemplate(input.type);
    if (!template) throw invalidImage('Tipo de post desconhecido');
    const row = await this.prisma.marketingPost.create({
      data: {
        shopId: p.shopId,
        type: template.type,
        headline: input.headline || template.headline,
        text: input.text || template.text,
        caption: input.caption || template.caption,
        consentNote: input.consentNote || DEFAULT_MARKETING_CONSENT,
      },
      select: SELECT,
    });
    return this.toPost(row, p.shopId);
  }

  async update(p: Principal, id: string, input: MarketingPostUpdate): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    const updated = await this.prisma.marketingPost.update({
      where: { id: row.id, shopId: p.shopId },
      data: {
        ...(input.headline !== undefined ? { headline: input.headline } : {}),
        ...(input.text !== undefined ? { text: input.text } : {}),
        ...(input.caption !== undefined ? { caption: input.caption } : {}),
        ...(input.consentNote !== undefined ? { consentNote: input.consentNote } : {}),
      },
      select: SELECT,
    });
    return this.toPost(updated, p.shopId);
  }

  /** A foto opcional do post: compacta, sobe para o bucket e o Postgres guarda só a URL. */
  async attachPhoto(
    p: Principal,
    id: string,
    file: UploadedImage | undefined,
  ): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    if (!file) throw invalidImage('Envie a foto no campo "file"');
    if (!this.storage.ready) throw unavailable();

    let photo;
    try {
      photo = await processMarketingPhoto(file.buffer, file.mimetype);
    } catch (error) {
      if (error instanceof MarketingPhotoError) throw invalidImage(error.message);
      throw error;
    }

    const key = `${marketingFolder(p.shopId)}post-${row.id}-${photo.hash}.webp`;
    try {
      await this.storage.put(key, photo.data, 'image/webp');
    } catch (error) {
      this.logger.error(`Falha ao enviar foto do post ao bucket: ${errorName(error)}`);
      throw unavailable();
    }

    const url = this.storage.publicUrl(key);
    const updated = await this.prisma.marketingPost.update({
      where: { id: row.id, shopId: p.shopId },
      data: { photoUrl: url },
      select: SELECT,
    });
    // A foto nova muda a arte: a arte antiga sai de circulação.
    await this.removeQuietly(p.shopId, row.artUrl);
    return this.toPost(updated, p.shopId);
  }

  /** Gera (ou refaz) a arte do post com a marca da creche e guarda a URL no Postgres. */
  async render(p: Principal, id: string): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    const { url } = await this.art.renderAndStore(row, p.shopId);
    const updated = await this.prisma.marketingPost.update({
      where: { id: row.id, shopId: p.shopId },
      data: { artUrl: url },
      select: SELECT,
    });
    return this.toPost(updated, p.shopId);
  }

  /** A foto sai do post (o arquivo no bucket fica; o post segue sem foto e a arte é refeita). */
  async removePhoto(p: Principal, id: string): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    if (!row.photoUrl) return this.toPost(row, p.shopId);
    const updated = await this.prisma.marketingPost.update({
      where: { id: row.id, shopId: p.shopId },
      data: { photoUrl: null },
      select: SELECT,
    });
    await this.removeQuietly(p.shopId, row.photoUrl);
    return this.toPost(updated, p.shopId);
  }

  /**
   * Exportação: a creche baixa a imagem e copia a legenda para postar no Instagram. Volta a arte
   * pronta (PNG) e o texto; nada é publicado pelo sistema.
   */
  async exportPost(
    p: Principal,
    id: string,
  ): Promise<{ art: Buffer; caption: string; consentNote: string }> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    // A arte é gerada na hora a partir do post e da marca: o que sai é sempre a versão atual.
    const art = await this.art.pngFor(row, p.shopId);
    return { art, caption: row.caption, consentNote: row.consentNote };
  }

  /** Marcar como publicado: registra a data (dono ou gerente). */
  async markPublished(p: Principal, id: string): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    const updated = await this.prisma.marketingPost.update({
      where: { id: row.id, shopId: p.shopId },
      data: { status: 'publicado', publishedAt: this.clock.now(), scheduledAt: null },
      select: SELECT,
    });
    return this.toPost(updated, p.shopId);
  }

  /**
   * Agendar: dono ou gerente confirmam o preview com hora. O carimbo do preview precisa bater
   * com a versão atual do post; sem preview confirmado, nada é agendado.
   */
  async schedule(p: Principal, id: string, input: MarketingSchedule): Promise<MarketingPost> {
    await this.assertPlan(p.shopId);
    const row = await this.owned(p.shopId, id);
    const preview = this.readPreview(p.shopId, input.preview);
    if (preview.postId !== row.id || preview.stamp !== this.previewStamp(row)) {
      throw previewMismatch();
    }

    const scheduledAt = new Date(input.scheduledAt);
    if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= this.clock.now().getTime()) {
      throw badSchedule();
    }

    const updated = await this.prisma.marketingPost.update({
      where: { id: row.id, shopId: p.shopId },
      data: { status: 'agendado', scheduledAt },
      select: SELECT,
    });
    return this.toPost(updated, p.shopId);
  }

  /** Carimbo da versão vista no preview (mudou algo no post, muda o carimbo). */
  private previewStamp(row: MarketingPostRow): string {
    return createHash('sha256')
      .update(
        [
          row.id,
          row.headline,
          row.text,
          row.caption,
          row.photoUrl ?? '',
          row.consentNote,
          row.updatedAt.toISOString(),
        ].join('|'),
      )
      .digest('hex')
      .slice(0, 16);
  }

  private signPreview(shopId: string, row: MarketingPostRow): string {
    return this.jwt.sign({ sub: row.id, shopId, stamp: this.previewStamp(row) });
  }

  private readPreview(shopId: string, token: string): { postId: string; stamp: string } {
    try {
      const payload = this.jwt.verify<{ sub?: string; shopId?: string; stamp?: string }>(token, {
        algorithms: ['HS256'],
      });
      if (!payload.sub || payload.shopId !== shopId || !payload.stamp) throw new Error('payload');
      return { postId: payload.sub, stamp: payload.stamp };
    } catch {
      throw previewMismatch();
    }
  }

  /** Só a própria loja vê e mexe nos posts: outra loja recebe 404, como se não existisse. */
  private async owned(shopId: string, id: string): Promise<MarketingPostRow> {
    const row = await this.prisma.marketingPost.findFirst({
      where: { id, shopId },
      select: SELECT,
    });
    if (!row) throw notFound('Post de marketing');
    return row;
  }

  /** Marketing é liberado em todos os planos; a chave existe para poder desligar pelo contrato. */
  private async assertPlan(shopId: string): Promise<void> {
    const plan = await this.plans.planOf(shopId);
    if (!PLAN_LIMITS[plan].marketing) {
      throw new AppError(403, ERROR_CODES.PLAN_LIMIT, 'Marketing está desligado no plano', {
        what: 'marketing',
      });
    }
  }

  private toPost(row: MarketingPostRow, shopId: string): MarketingPost {
    const template = marketingTemplate(row.type);
    return {
      id: row.id,
      type: row.type,
      typeLabel: template?.name ?? row.type,
      status: row.status,
      headline: row.headline,
      text: row.text,
      caption: row.caption,
      consentNote: row.consentNote,
      photoUrl: row.photoUrl,
      artUrl: row.artUrl,
      previewToken: this.signPreview(shopId, row),
      scheduledAt: row.scheduledAt?.toISOString() ?? null,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * A fila de agendados: no horário, o post vira "pronto para publicar" e aparece na central
   * (PET-15) para a creche exportar. Nada é publicado pelo sistema.
   */
  @Cron('*/1 * * * *')
  async promoteScheduled(): Promise<number> {
    const now = this.clock.now();
    const due = await this.prisma.marketingPost.findMany({
      where: { status: 'agendado', scheduledAt: { lte: now } },
      select: { id: true, shopId: true, headline: true },
      take: 100,
    });
    for (const post of due) {
      await this.prisma.marketingPost.update({
        where: { id: post.id },
        data: { status: 'pronto' },
      });
      await this.notifications.recordReadyPost({
        shopId: post.shopId,
        postId: post.id,
        headline: post.headline,
        readyAt: now.toISOString(),
      });
    }
    if (due.length) {
      this.logger.log(`Posts agendados viraram "pronto para publicar": ${due.length}`);
    }
    return due.length;
  }

  /** Apaga um arquivo do bucket da própria loja. Falha não desfaz nada: só vai para o log. */
  private async removeQuietly(shopId: string, url: string | null): Promise<void> {
    if (!url) return;
    const key = this.storage.keyOf(url);
    if (!key || !key.startsWith(marketingFolder(shopId))) return;
    try {
      await this.storage.remove(key);
    } catch (error) {
      this.logger.warn(`Falha ao apagar arquivo do bucket: ${errorName(error)}`);
    }
  }
}
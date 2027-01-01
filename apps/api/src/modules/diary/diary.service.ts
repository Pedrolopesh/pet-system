import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  checkDiaryLimits,
  diaryKindOf,
  type DiaryLimits,
  type DiaryMedia,
  type DiaryMoment,
  diaryMomentSchema,
  type DiaryPost,
  type DiarySettings,
  ERROR_CODES,
  type TutorDayPost,
  type TutorDiaryPost,
  type TutorPetDay,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { notFound } from '../../common/not-found.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { TutorClaims } from '../portal/tutor-auth.service.js';
import { EXTENSIONS, limitsOf, sniffContentType } from './diary.rules.js';
import { invalidMedia } from './diary-upload.interceptor.js';
import { MediaStorage } from './media-storage.js';

/** Arquivo recebido no envio, já em disco (só o que a rota usa do multer). */
export type UploadedMedia = { path: string; size: number };

/** Pasta do diário da loja no bucket: shops/{shopId}/diary/. */
export const diaryFolder = (shopId: string): string => `shops/${shopId}/diary/`;

const unavailable = (): AppError =>
  new AppError(
    503,
    ERROR_CODES.STORAGE_UNAVAILABLE,
    'Não foi possível guardar as mídias agora. Tente de novo em alguns minutos',
  );

const demoReadOnly = (): AppError =>
  new AppError(403, ERROR_CODES.DEMO_READ_ONLY, 'Na loja de demonstração isso fica desligado');

const POST_SELECT = {
  id: true,
  day: true,
  caption: true,
  createdAt: true,
  origin: true,
  moment: true,
  author: { select: { name: true } },
  pets: { select: { pet: { select: { id: true, name: true, species: true, breed: true } } }, orderBy: { pet: { name: 'asc' } } },
  media: {
    select: { id: true, kind: true, url: true, contentType: true, sizeBytes: true },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.DiaryPostSelect;

type MediaRow = Prisma.DiaryMediaGetPayload<{
  select: { id: true; kind: true; url: true; contentType: true; sizeBytes: true };
}>;

const toMedia = (m: MediaRow): DiaryMedia => ({
  id: m.id,
  kind: m.kind === 'video' ? 'video' : 'foto',
  url: m.url,
  contentType: m.contentType,
  sizeBytes: m.sizeBytes,
});

const toPost = (r: Prisma.DiaryPostGetPayload<{ select: typeof POST_SELECT }>): DiaryPost => ({
  id: r.id,
  day: r.day,
  caption: r.caption,
  createdAt: r.createdAt.toISOString(),
  author: r.author.name,
  origin: r.origin,
  pets: r.pets.map((l) => l.pet),
  media: r.media.map(toMedia),
});

const toTutorPost = (r: Prisma.DiaryPostGetPayload<{ select: typeof POST_SELECT }>): TutorDiaryPost => ({
  id: r.id,
  day: r.day,
  caption: r.caption,
  createdAt: r.createdAt.toISOString(),
  origin: r.origin,
  pets: r.pets.map((l) => l.pet),
  media: r.media.map(toMedia),
});

const toMoment = (v: string | null): DiaryMoment | null => {
  const r = diaryMomentSchema.safeParse(v);
  return r.success ? r.data : null;
};

const toDayPost = (r: Prisma.DiaryPostGetPayload<{ select: typeof POST_SELECT }>): TutorDayPost => ({
  ...toTutorPost(r),
  moment: toMoment(r.moment),
});

/** Tentativas de apagar cada arquivo logo após a exclusão; o que falhar fica para a rotina. */
const PURGE_ATTEMPTS = 3;
const LIST_LIMIT = 100;

/**
 * Fotos e vídeos do diário. Subir: confere limites da creche, envia ao R2 e só então grava o post.
 * Apagar: o post sai do diário primeiro (e guarda quem apagou e quando); os arquivos do R2 saem
 * depois, com nova tentativa em caso de falha. O arquivo só vai embora com o post.
 */
@Injectable()
export class DiaryService {
  private readonly logger = new Logger('Diario');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MediaStorage) private readonly storage: MediaStorage,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async limits(shopId: string): Promise<DiaryLimits> {
    return limitsOf(await this.prisma.shopMediaSettings.findUnique({ where: { shopId } }));
  }

  async settings(shopId: string): Promise<DiarySettings> {
    return { limits: await this.limits(shopId), available: this.storage.ready };
  }

  async list(shopId: string, petId?: string): Promise<DiaryPost[]> {
    const rows = await this.prisma.diaryPost.findMany({
      where: { shopId, deletedAt: null, ...(petId ? { pets: { some: { petId } } } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
      select: POST_SELECT,
    });
    return rows.map(toPost);
  }

  /** Posts dos pets do tutor, só com os pets dele. Quem não é dono do pet não vê nada. */
  async listForTutor(t: TutorClaims, petId?: string): Promise<TutorDiaryPost[]> {
    if (!t.clientId) return [];
    const mine = { pet: { clientId: t.clientId, client: { shopId: t.shopId } } };
    const rows = await this.prisma.diaryPost.findMany({
      where: {
        shopId: t.shopId,
        deletedAt: null,
        pets: { some: { ...mine, ...(petId ? { petId } : {}) } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
      select: {
        ...POST_SELECT,
        // Os outros pets marcados (de outros tutores) não aparecem para este tutor.
        pets: { ...POST_SELECT.pets, where: mine },
      },
    });
    return rows.map(toTutorPost);
  }

  /**
   * Dia aberto do pet (PET-232): posts do dia e faixa de estado do atendimento. O escopo vem do token
   * do portal: pet de outro tutor ou de outra loja dá 404. Dia sem post volta lista vazia.
   */
  async dayForTutor(t: TutorClaims, petId: string, day?: string): Promise<TutorPetDay> {
    if (!t.clientId) throw notFound('Pet');
    const tz = this.env.SHOP_TIMEZONE;
    const mine = { clientId: t.clientId, client: { shopId: t.shopId } };
    const pet = await this.prisma.pet.findFirst({ where: { id: petId, ...mine }, select: { id: true } });
    if (!pet) throw notFound('Pet');

    const theDay = day ?? localDay(this.clock.now(), tz);
    const from = startOfLocalDay(new Date(`${theDay}T12:00:00Z`), tz);
    const to = new Date(from.getTime() + 86_400_000);

    const [rows, visits] = await Promise.all([
      this.prisma.diaryPost.findMany({
        where: { shopId: t.shopId, deletedAt: null, day: theDay, pets: { some: { petId, pet: mine } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: LIST_LIMIT,
        select: { ...POST_SELECT, pets: { ...POST_SELECT.pets, where: { pet: mine } } },
      }),
      this.prisma.appointment.findMany({
        where: {
          shopId: t.shopId,
          clientId: t.clientId,
          petId,
          status: { notIn: ['cancelado', 'faltou'] },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
        orderBy: { startsAt: 'asc' },
        select: { arrivedAt: true, readyAt: true, departedAt: true },
      }),
    ]);
    const visit = visits.find((v) => v.arrivedAt) ?? visits[0];
    return {
      petId,
      day: theDay,
      status: {
        arrivedAt: visit?.arrivedAt?.toISOString() ?? null,
        readyAt: visit?.readyAt?.toISOString() ?? null,
        departedAt: visit?.departedAt?.toISOString() ?? null,
      },
      posts: rows.map(toDayPost),
    };
  }

  async create(
    p: Principal,
    files: UploadedMedia[],
    petIds: string[],
    caption: string,
  ): Promise<DiaryPost> {
    try {
      if (p.isDemo) throw demoReadOnly();
      const limits = await this.limits(p.shopId);

      // Os limites valem antes de qualquer coisa ir para o bucket.
      const checked: { path: string; size: number; contentType: string }[] = [];
      for (const file of files) {
        checked.push({ ...file, contentType: await this.sniff(file.path) });
      }
      const refusal = checkDiaryLimits(checked, limits);
      if (refusal) throw invalidMedia(refusal);

      // Todos os pets são da mesma loja que quem posta.
      const ids = [...new Set(petIds)];
      const pets = await this.prisma.pet.findMany({
        where: { id: { in: ids }, client: { shopId: p.shopId } },
        select: { id: true },
      });
      if (pets.length !== ids.length) throw notFound('Pet');

      if (!this.storage.ready) throw unavailable();

      const postId = randomUUID();
      const uploaded: { key: string; url: string; file: (typeof checked)[number] }[] = [];
      try {
        for (const file of checked) {
          const key = `${diaryFolder(p.shopId)}${postId}/${randomUUID()}.${EXTENSIONS[file.contentType]}`;
          await this.storage.put(key, file.path, file.size, file.contentType);
          uploaded.push({ key, url: this.storage.publicUrl(key), file });
        }
      } catch (error) {
        await this.removeAll(uploaded.map((u) => u.key));
        if (error instanceof AppError) throw error;
        this.logger.error(`Falha ao enviar mídia ao R2: ${errorName(error)}`);
        throw unavailable();
      }

      try {
        const row = await this.prisma.diaryPost.create({
          data: {
            id: postId,
            shopId: p.shopId,
            authorId: p.userId,
            day: localDay(this.clock.now(), this.env.SHOP_TIMEZONE),
            caption,
            media: {
              create: uploaded.map((u, position) => ({
                kind: diaryKindOf(u.file.contentType) === 'video' ? 'video' : 'foto',
                objectKey: u.key,
                url: u.url,
                contentType: u.file.contentType,
                sizeBytes: u.file.size,
                position,
              })),
            },
            pets: { create: ids.map((petId) => ({ petId, shopId: p.shopId })) },
          },
          select: POST_SELECT,
        });
        return toPost(row);
      } catch (error) {
        // O banco não gravou: os arquivos novos não servem para nada.
        await this.removeAll(uploaded.map((u) => u.key));
        throw error;
      }
    } finally {
      await Promise.all(files.map((f) => unlink(f.path).catch(() => undefined)));
    }
  }

  /** Apaga o post: sai do diário agora e os arquivos saem do R2 em seguida. */
  async deletePost(p: Principal, postId: string): Promise<void> {
    if (p.isDemo) throw demoReadOnly();
    const done = await this.prisma.diaryPost.updateMany({
      where: { id: postId, shopId: p.shopId, deletedAt: null },
      data: { deletedAt: this.clock.now(), deletedById: p.userId },
    });
    if (done.count === 0) throw notFound('Post');
    await this.purge(postId, PURGE_ATTEMPTS);
  }

  /**
   * Tira um pet do post: só o vínculo some. Com o último pet, o post inteiro é apagado (e os
   * arquivos com ele). A linha do post é travada para duas retiradas ao mesmo tempo não deixarem
   * um post sem pet nenhum.
   */
  async removePet(p: Principal, postId: string, petId: string): Promise<{ postDeleted: boolean }> {
    if (p.isDemo) throw demoReadOnly();
    const postDeleted = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM diary_posts
        WHERE id = ${postId}::uuid AND shop_id = ${p.shopId}::uuid AND deleted_at IS NULL
        FOR UPDATE`;
      if (locked.length === 0) throw notFound('Post');
      const removed = await tx.diaryPostPet.deleteMany({
        where: { postId, petId, shopId: p.shopId },
      });
      if (removed.count === 0) throw notFound('Pet no post');
      const left = await tx.diaryPostPet.count({ where: { postId } });
      if (left > 0) return false;
      await tx.diaryPost.update({
        where: { id: postId },
        data: { deletedAt: this.clock.now(), deletedById: p.userId },
      });
      return true;
    });
    if (postDeleted) await this.purge(postId, PURGE_ATTEMPTS);
    return { postDeleted };
  }

  /** Apaga do R2 os arquivos de posts já apagados. Se algum falhar, tenta de novo na próxima rodada. */
  @Cron('*/10 * * * *')
  async retryPurges(): Promise<number> {
    const pending = await this.prisma.diaryPost.findMany({
      where: { deletedAt: { not: null }, purgedAt: null },
      orderBy: { deletedAt: 'asc' },
      take: 50,
      select: { id: true },
    });
    let done = 0;
    for (const post of pending) {
      if (await this.purge(post.id, 1)) done++;
    }
    return done;
  }

  /** Apaga os objetos do post no R2 e marca o fim. false se algum arquivo ficou para a próxima. */
  private async purge(postId: string, attempts: number): Promise<boolean> {
    const post = await this.prisma.diaryPost.findUnique({
      where: { id: postId },
      select: { shopId: true, media: { select: { objectKey: true } } },
    });
    if (!post) return true;
    const folder = diaryFolder(post.shopId);
    let ok = true;
    for (const { objectKey } of post.media) {
      if (!objectKey.startsWith(folder)) {
        // Nunca apaga fora da pasta da própria loja.
        this.logger.warn(`Arquivo fora da pasta da loja não foi apagado: ${objectKey}`);
        continue;
      }
      if (!(await this.removeWithRetry(objectKey, attempts))) ok = false;
    }
    if (ok) {
      await this.prisma.diaryPost.update({
        where: { id: postId },
        data: { purgedAt: this.clock.now() },
      });
    }
    return ok;
  }

  private async removeWithRetry(key: string, attempts: number): Promise<boolean> {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await this.storage.remove(key);
        return true;
      } catch (error) {
        this.logger.warn(`Falha ao apagar ${key} do R2 (tentativa ${attempt}): ${errorName(error)}`);
        if (attempt < attempts) await sleep(attempt * 200);
      }
    }
    return false;
  }

  private async removeAll(keys: string[]): Promise<void> {
    for (const key of keys) await this.removeWithRetry(key, 2);
  }

  /** Tipo real do arquivo pelos primeiros bytes; recusa o que não é foto nem vídeo aceito. */
  private async sniff(path: string): Promise<string> {
    const handle = await open(path, 'r');
    try {
      const head = Buffer.alloc(16);
      const { bytesRead } = await handle.read(head, 0, 16, 0);
      const type = sniffContentType(head.subarray(0, bytesRead));
      if (!type) {
        throw invalidMedia(
          'Só fotos (JPG, PNG, WebP ou GIF) e vídeos (MP4, MOV ou WebM) são aceitos',
        );
      }
      return type;
    } finally {
      await handle.close();
    }
  }
}

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : 'desconhecido';

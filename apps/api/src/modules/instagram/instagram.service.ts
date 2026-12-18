import { randomUUID } from 'node:crypto';
import { readFile, unlink } from 'node:fs/promises';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  ERROR_CODES,
  INSTAGRAM_ALERT_AFTER_MINUTES,
  INSTAGRAM_MAX_INTERVAL_MINUTES,
  INSTAGRAM_MIN_INTERVAL_MINUTES,
  type InstagramActionResult,
  type InstagramConnection,
  type InstagramConnectResult,
  type InstagramQueueItem,
  type InstagramSettings,
  type InstagramStatus,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EXTENSIONS, sniffContentType } from '../diary/diary.rules.js';
import { MediaStorage } from '../diary/media-storage.js';
import { instagramMediaFolder } from './instagram.js';

/**
 * Intervalo de busca enquanto a creche não conectou: 120 minutos. Depois de conectar, o valor é o
 * da coluna instagram_connections.interval_minutes (a dona pode trocar entre 30 e 720); o padrão
 * de 120 vem do banco, nunca de constante no código.
 */
const DEFAULT_INTERVAL_MINUTES = 120;

/** Itens por busca: com um limite, nem uma creche muito movimentada estoura a cota da Meta. */
export const MAX_ITEMS_PER_SYNC = 50;

/** Fila da tela: até 100 itens por vez. */
const QUEUE_LIMIT = 100;

/**
 * Conexão como a tela da creche vê. O token fica de fora: nenhuma rota o devolve e ele nunca vai
 * para o painel.
 */
export type ConnectionView = InstagramConnection;

/** Item que a busca encontra no Instagram (via PET-18, quando o app da Meta estiver aprovado). */
export type InstagramItem = {
  kind: 'post' | 'story';
  externalId: string;
  permalink: string | null;
  caption: string;
  publishedAt: Date | null;
  /** Arquivo já baixado em disco: a URL da Meta expira e a cópia vai para o bucket da loja. */
  file: { path: string; size: number };
};

export type ConnectionRow = Prisma.InstagramConnectionGetPayload<{
  select: {
    id: true;
    shopId: true;
    state: true;
    intervalMinutes: true;
    lastSyncAt: true;
    lastSyncError: true;
  };
}>;

/**
 * Fonte dos itens do Instagram. A real (PET-18) ainda não existe: o app da Meta está em aprovação,
 * então `approved` é false e o job não busca nada.
 */
export abstract class InstagramClient {
  /** false enquanto o app da Meta não está aprovado: nada é buscado. */
  abstract readonly approved: boolean;
  /** Itens novos da conta conectada (posts de feed e stories das últimas 24h), com a mídia baixada. */
  abstract fetch(): Promise<InstagramItem[]>;
}

const CONNECTION_SELECT = {
  id: true,
  shopId: true,
  state: true,
  intervalMinutes: true,
  lastSyncAt: true,
  lastSyncError: true,
} satisfies Prisma.InstagramConnectionSelect;

type QueueMedia = Prisma.InstagramImportGetPayload<{
  select: { media: { select: { id: true; kind: true; url: true; contentType: true; sizeBytes: true } } };
}>['media'];

const toMedia = (m: NonNullable<QueueMedia>): InstagramQueueItem['media'][number] => ({
  id: m.id,
  kind: m.kind === 'video' ? 'video' : 'foto',
  url: m.url,
  contentType: m.contentType,
  sizeBytes: m.sizeBytes,
});

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'P2002';

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'desconhecido');

const demoReadOnly = (): AppError =>
  new AppError(403, ERROR_CODES.DEMO_READ_ONLY, 'Na loja de demonstração isso fica desligado');

const ownerOnly = (): AppError =>
  new AppError(403, ERROR_CODES.FORBIDDEN, 'Só a dona da creche mexe na conexão do Instagram');

/**
 * Conexão com o Instagram e a fila "para marcar" (PET-13).
 *
 * - Conexão: só o dono conecta, desconecta e troca o intervalo (a API confere a permissão
 *   connectInstagram); os demais papéis veem a tela em modo somente leitura. O token fica só no
 *   banco, por loja, e nunca sai por rota.
 * - Job: roda só para lojas com conexão ativa, cada uma no seu intervalo. A busca baixa a mídia
 *   para o bucket da loja antes de criar o item na fila.
 * - Marcar: o pet precisa ser da mesma loja; nasce o post no diário com origin "instagram" e só
 *   então o tutor daquele pet vê. Item nunca marcado não chega a nenhum tutor.
 */
@Injectable()
export class InstagramService {
  private readonly logger = new Logger('Instagram');
  /** Escudo barato por processo; a trava de verdade é o update condicional em runSyncs. */
  private readonly syncing = new Set<string>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MediaStorage) private readonly storage: MediaStorage,
    @Inject(InstagramClient) private readonly client: InstagramClient,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Estado da tela da creche: conexão, fila e o alerta de itens parados há mais de 2h. */
  async status(p: Principal): Promise<InstagramStatus> {
    const connection = await this.rowOf(p);
    const rows = await this.prisma.instagramImport.findMany({
      where: { shopId: p.shopId, postId: null, dismissedAt: null },
      orderBy: { importedAt: 'asc' },
      take: QUEUE_LIMIT,
      select: {
        id: true,
        kind: true,
        externalId: true,
        permalink: true,
        caption: true,
        publishedAt: true,
        importedAt: true,
        media: { select: { id: true, kind: true, url: true, contentType: true, sizeBytes: true } },
      },
    });
    const staleBefore = this.clock.now().getTime() - INSTAGRAM_ALERT_AFTER_MINUTES * 60_000;
    const queue: InstagramQueueItem[] = rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      externalId: r.externalId,
      permalink: r.permalink,
      caption: r.caption,
      publishedAt: r.publishedAt?.toISOString() ?? null,
      importedAt: r.importedAt.toISOString(),
      media: r.media ? [toMedia(r.media)] : [],
      stale: r.importedAt.getTime() <= staleBefore,
    }));
    return {
      ...this.viewOf(connection, p),
      lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
      lastSyncError: connection?.lastSyncError ?? null,
      queue,
    };
  }

  /** A tela de configurações mostra só a conexão. */
  async settings(p: Principal): Promise<InstagramSettings> {
    return { connection: this.viewOf(await this.rowOf(p), p) };
  }

  private rowOf(p: Principal): Promise<ConnectionRow | null> {
    return this.prisma.instagramConnection.findUnique({
      where: { shopId: p.shopId },
      select: CONNECTION_SELECT,
    });
  }

  /** A conexão como a tela vê: sem o token, e com canEdit só para o dono fora da demonstração. */
  private viewOf(connection: ConnectionRow | null, p: Principal): ConnectionView {
    return {
      state: connection?.state ?? 'desconectada',
      // Sem linha de conexão (loja que nunca conectou) o padrão é o de 120 minutos do banco.
      intervalMinutes: connection?.intervalMinutes ?? DEFAULT_INTERVAL_MINUTES,
      canEdit: p.role === 'dono' && !p.isDemo,
    };
  }

  /**
   * Conectar a conta Business. Até o app da Meta ser aprovado (PET-18), a resposta é "aguardando
   * aprovação da Meta": a conexão fica registrada e, enquanto isso, o conteúdo entra pelo diário.
   */
  async connect(p: Principal): Promise<InstagramConnectResult> {
    if (p.role !== 'dono') throw ownerOnly();
    if (p.isDemo) throw demoReadOnly();
    const existing = await this.prisma.instagramConnection.findUnique({
      where: { shopId: p.shopId },
      select: { state: true },
    });
    // Reconectar não desliga o que já funciona: uma conexão que está ativa continua ativa.
    const state: InstagramConnectResult['state'] =
      existing?.state === 'ativa' ? 'ativa' : 'aguardando_aprovacao';
    await this.prisma.instagramConnection.upsert({
      where: { shopId: p.shopId },
      create: {
        shopId: p.shopId,
        igUserId: `ig-${randomUUID()}`,
        username: '',
        // O token de acesso só chega com o app da Meta aprovado (PET-18); até lá fica reservado.
        accessToken: '',
        state,
      },
      // Reconectar mantém a configuração de intervalo e os itens já importados.
      update: { state, lastSyncError: null },
    });
    this.logger.log(`Loja ${p.shopId} conectou o Instagram`);
    if (state === 'ativa') {
      return { state, message: 'A conexão com o Instagram da creche está ativa.' };
    }
    return {
      state,
      message:
        'Conexão registrada. Aguardando aprovação da Meta: enquanto isso, as fotos e vídeos do dia entram pelo diário da creche.',
    };
  }

  /** Desconectar: a busca para e o token é invalidado. Nada é apagado. */
  async disconnect(p: Principal): Promise<InstagramActionResult> {
    if (p.role !== 'dono') throw ownerOnly();
    if (p.isDemo) throw demoReadOnly();
    const done = await this.prisma.instagramConnection.updateMany({
      // Só conta se ainda havia conexão: desconectar duas vezes dá 404 na segunda.
      where: { shopId: p.shopId, state: { not: 'desconectada' } },
      data: { state: 'desconectada', accessToken: '', lastSyncError: null },
    });
    if (done.count === 0) throw notFound('Conexão com o Instagram');
    this.logger.log(`Loja ${p.shopId} desconectou o Instagram`);
    return { ok: true };
  }

  /** A dona ajusta o intervalo de busca da creche (em minutos). */
  async updateSettings(p: Principal, input: { intervalMinutes: number }): Promise<InstagramSettings> {
    if (p.role !== 'dono') throw ownerOnly();
    if (p.isDemo) throw demoReadOnly();
    const { intervalMinutes } = input;
    if (
      !Number.isInteger(intervalMinutes) ||
      intervalMinutes < INSTAGRAM_MIN_INTERVAL_MINUTES ||
      intervalMinutes > INSTAGRAM_MAX_INTERVAL_MINUTES
    ) {
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        `O intervalo precisa ser de ${INSTAGRAM_MIN_INTERVAL_MINUTES} a ${INSTAGRAM_MAX_INTERVAL_MINUTES} minutos`,
      );
    }
    const done = await this.prisma.instagramConnection.updateMany({
      where: { shopId: p.shopId },
      data: { intervalMinutes },
    });
    if (done.count === 0) throw notFound('Conexão com o Instagram');
    return { connection: this.viewOf(await this.rowOf(p), p) };
  }

  /**
   * Marcar um pet no item da fila: nasce o post no diário (origin "instagram") com a mídia que já
   * está no bucket e o item sai da fila. Pet de fora da loja não se marca.
   */
  async mark(p: Principal, id: string, input: { petId: string }): Promise<InstagramActionResult> {
    if (p.isDemo) throw demoReadOnly();
    const item = await this.prisma.instagramImport.findUnique({
      where: { id },
      select: { id: true, shopId: true, caption: true, postId: true, dismissedAt: true },
    });
    if (!item || item.shopId !== p.shopId || item.dismissedAt || item.postId) throw notFound('Item da fila');

    const pet = await this.prisma.pet.findFirst({
      where: { id: input.petId, client: { shopId: p.shopId } },
      select: { id: true },
    });
    if (!pet) throw notFound('Pet');

    const postId = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM instagram_imports
        WHERE id = ${id}::uuid AND shop_id = ${p.shopId}::uuid AND post_id IS NULL AND dismissed_at IS NULL
        FOR UPDATE`;
      if (locked.length === 0) throw notFound('Item da fila');
      // O post usa o arquivo que já está no bucket: só copia a linha da mídia.
      const media = await tx.instagramImportMedia.findUnique({ where: { importId: id } });
      await tx.diaryPost.create({
        data: {
          id: postId,
          shopId: p.shopId,
          authorId: p.userId,
          day: localDay(this.clock.now(), this.env.SHOP_TIMEZONE),
          caption: item.caption.slice(0, 300),
          origin: 'instagram',
          ...(media
            ? {
                media: {
                  create: {
                    kind: media.kind,
                    objectKey: media.objectKey,
                    url: media.url,
                    contentType: media.contentType,
                    sizeBytes: media.sizeBytes,
                    position: 0,
                  },
                },
              }
            : {}),
          pets: { create: { petId: input.petId, shopId: p.shopId } },
        },
      });
      await tx.instagramImport.update({
        where: { id },
        data: { postId, markedById: p.userId, markedAt: this.clock.now() },
      });
    });
    this.logger.log(`Item ${id} marcado com o pet ${input.petId}`);
    return { ok: true };
  }

  /**
   * Descartar um item sem marcar: some da fila e nunca chega ao tutor. Nada é apagado do banco.
   * Só a dona: descartar um item já marcado tira o post do diário, e apagar post é coisa de dona.
   */
  async dismiss(p: Principal, id: string): Promise<InstagramActionResult> {
    if (p.role !== 'dono') throw ownerOnly();
    if (p.isDemo) throw demoReadOnly();
    const done = await this.prisma.instagramImport.updateMany({
      where: { id, shopId: p.shopId, dismissedAt: null, postId: null },
      data: { dismissedAt: this.clock.now(), dismissedById: p.userId },
    });
    if (done.count === 0) throw notFound('Item da fila');
    return { ok: true };
  }

  /**
   * O que roda a cada minuto: olha as conexões ativas (loja de demonstração fora) e chama a busca
   * de cada uma. Cada loja só é buscada quando já passou o próprio intervalo.
   */
  @Cron('* * * * *')
  async syncDueShops(): Promise<number> {
    if (!this.client.approved) return 0;
    const connections = await this.prisma.instagramConnection.findMany({
      where: { state: 'ativa', shop: { isDemo: false } },
      select: { shopId: true },
      orderBy: { shopId: 'asc' },
    });
    let done = 0;
    for (const { shopId } of connections) {
      if (await this.runSyncs(shopId)) done++;
    }
    return done;
  }

  /**
   * Busca de uma creche: só quando a última busca já passou do próprio intervalo
   * (instagram_connections.interval_minutes; com o padrão de 120 minutos, ~12 chamadas por dia).
   * Conexão que não está "ativa" (e loja de demonstração) não é buscada. Enquanto o app da Meta
   * não está aprovado (client.approved = false) também não busca.
   */
  async runSyncs(shopId: string): Promise<number> {
    if (!this.client.approved || this.syncing.has(shopId)) return 0;
    const connection = await this.prisma.instagramConnection.findUnique({
      where: { shopId },
      select: { ...CONNECTION_SELECT, shop: { select: { isDemo: true } } },
    });
    if (!connection || connection.state !== 'ativa' || connection.shop.isDemo) return 0;
    if (!this.due(connection)) return 0;
    // Trava no banco: a busca desta creche é reservada com um update condicional, então duas
    // instâncias da API (ou duas passadas juntas) não buscam a mesma creche ao mesmo tempo.
    const claimed = await this.prisma.instagramConnection.updateMany({
      where: {
        id: connection.id,
        state: 'ativa',
        OR: [{ lastSyncAt: null }, { lastSyncAt: { lte: this.cutoffOf(connection) } }],
      },
      data: { lastSyncAt: this.clock.now() },
    });
    if (claimed.count === 0) return 0;
    this.syncing.add(shopId);
    try {
      await this.syncShop(connection);
    } finally {
      this.syncing.delete(shopId);
    }
    return 1;
  }

  /** A loja já passou do próprio intervalo (última busca + o intervalo da creche <= agora)? */
  private due(connection: ConnectionRow): boolean {
    const last = connection.lastSyncAt?.getTime();
    if (last === undefined) return true;
    return this.clock.now().getTime() - last >= connection.intervalMinutes * 60_000;
  }

  /** Até quando vale a busca que está sendo reservada: a última busca menos o intervalo da creche. */
  private cutoffOf(connection: ConnectionRow): Date {
    return new Date(this.clock.now().getTime() - connection.intervalMinutes * 60_000);
  }

  /** Busca de uma loja: baixa a mídia para o bucket e cria os itens na fila (id externo único). */
  private async syncShop(connection: ConnectionRow): Promise<void> {
    const now = this.clock.now();
    try {
      // A PET-18 busca os stories e posts desta conexão (token no banco); aqui recebe a lista pronta.
      const items = (await this.client.fetch()).slice(0, MAX_ITEMS_PER_SYNC);
      let imported = 0;
      for (const item of items) {
        try {
          if (await this.storeItem(connection, item)) imported++;
        } catch (error) {
          // Um item com problema não derruba a busca dos outros.
          this.logger.warn(`Item ${item.externalId} não entrou na fila: ${errorName(error)}`);
        } finally {
          await unlink(item.file.path).catch(() => undefined);
        }
      }
      // A hora da busca já foi reservada em runSyncs; aqui só limpa a falha anterior.
      await this.prisma.instagramConnection.update({
        where: { id: connection.id },
        data: { lastSyncError: null },
      });
      this.logger.log(`Busca da loja ${connection.shopId}: ${imported} itens novos`);
    } catch (error) {
      // Token expirado ou erro da Meta: a conexão sai do "ativa" e a busca para até a dona reconectar.
      const message = error instanceof Error && error.message ? error.message : 'erro desconhecido';
      await this.prisma.instagramConnection.update({
        where: { id: connection.id },
        data: { state: 'erro', lastSyncAt: now, lastSyncError: message.slice(0, 300) },
      });
      this.logger.error(`Busca da loja ${connection.shopId} falhou: ${message}`);
    }
  }

  /**
   * Grava o item na fila: a mídia vai para o bucket do R2 da loja
   * (shops/{shopId}/diary/instagram/...) e o banco guarda só a URL do bucket. false quando o id
   * externo já estava importado.
   */
  private async storeItem(connection: ConnectionRow, item: InstagramItem): Promise<boolean> {
    const { shopId } = connection;
    if (!this.storage.ready) throw new Error('bucket de mídia indisponível');
    const contentType = await sniff(item.file.path);
    const key = `${instagramMediaFolder(shopId)}${randomUUID()}.${EXTENSIONS[contentType]}`;
    await this.storage.put(key, item.file.path, item.file.size, contentType);

    try {
      await this.prisma.instagramImport.create({
        data: {
          shopId,
          connectionId: connection.id,
          // A hora de entrada na fila vem do relógio do app: é ela que conta as 2h do alerta.
          importedAt: this.clock.now(),
          kind: item.kind,
          externalId: item.externalId.slice(0, 64),
          permalink: item.permalink?.slice(0, 500) ?? null,
          caption: item.caption.slice(0, 2200),
          publishedAt: item.publishedAt,
          media: {
            create: {
              kind: contentType.startsWith('video/') ? 'video' : 'foto',
              objectKey: key,
              url: this.storage.publicUrl(key),
              contentType,
              sizeBytes: item.file.size,
            },
          },
        },
      });
      return true;
    } catch (error) {
      // Id externo já importado (busca repetida): não duplica e o objeto novo sai do bucket.
      await this.storage.remove(key).catch(() => undefined);
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }
}

/** Tipo real do arquivo pelos primeiros bytes (o que a Meta informou não é confiável). */
async function sniff(path: string): Promise<string> {
  const body = await readFile(path);
  const type = sniffContentType(body.subarray(0, 16));
  if (!type) throw new Error('mídia não reconhecida');
  return type;
}
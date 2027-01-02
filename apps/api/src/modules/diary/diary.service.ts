import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  checkAudioLimit,
  checkDiaryLimits,
  DIARY_MOMENT_CONFIG_KEY,
  DIARY_MOMENT_LABELS,
  diaryKindOf,
  type DiaryLimits,
  type DiaryMedia,
  type DiaryMoment,
  type DiaryPost,
  type DiarySettings,
  ERROR_CODES,
  type TranscriptionSettings,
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
import { Transcriber } from '../transcription/transcriber.js';
import { EXTENSIONS, limitsOf, sniffAudioType, sniffContentType } from './diary.rules.js';
import { DiaryConfigService } from './diary-config.service.js';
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

const MEDIA_SELECT = {
  id: true,
  kind: true,
  url: true,
  contentType: true,
  sizeBytes: true,
  transcript: true,
  transcriptState: true,
  tutorListens: true,
} satisfies Prisma.DiaryMediaSelect;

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
    select: MEDIA_SELECT,
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.DiaryPostSelect;

type MediaRow = Prisma.DiaryMediaGetPayload<{ select: typeof MEDIA_SELECT }>;

const toMedia = (m: MediaRow): DiaryMedia => ({
  id: m.id,
  kind: m.kind === 'video' ? 'video' : m.kind === 'audio' ? 'audio' : 'foto',
  url: m.url,
  contentType: m.contentType,
  sizeBytes: m.sizeBytes,
  transcript: m.transcript,
  transcriptState: m.transcriptState,
});

/**
 * Mídia como o tutor vê (PET-236): áudio gravado com "Tutor ouve o áudio" desligado chega sem o
 * arquivo, só com o texto. O valor foi fixado na hora do post; mudar a configuração depois não altera.
 */
const toTutorMedia = (m: MediaRow): DiaryMedia =>
  m.kind === 'audio' && !m.tutorListens ? { ...toMedia(m), url: '', playable: false } : toMedia(m);

const toPost = (r:Prisma.DiaryPostGetPayload<{ select: typeof POST_SELECT }>): DiaryPost => ({
  id: r.id,
  day: r.day,
  caption: r.caption,
  createdAt: r.createdAt.toISOString(),
  author: r.author.name,
  origin: r.origin,
  moment: r.moment,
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
  media: r.media.map(toTutorMedia),
});

/** O banco só guarda os quatro momentos (enum); post sem momento volta null. */
const toDayPost = (r: Prisma.DiaryPostGetPayload<{ select: typeof POST_SELECT }>): TutorDayPost => ({
  ...toTutorPost(r),
  moment: r.moment,
});

/** Tentativas de apagar cada arquivo logo após a exclusão; o que falhar fica para a rotina. */
const PURGE_ATTEMPTS = 3;
const LIST_LIMIT = 100;
/** Uma tentativa e no máximo uma nova para cada áudio (PET-234). */
const TRANSCRIBE_ATTEMPTS = 2;
const STALE_TRANSCRIPTION_MS = 10 * 60_000;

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
    @Inject(Transcriber) private readonly transcriber: Transcriber,
    @Inject(DiaryConfigService) private readonly diaryConfig: DiaryConfigService,
  ) {}

  async limits(shopId: string): Promise<DiaryLimits> {
    return limitsOf(await this.prisma.shopMediaSettings.findUnique({ where: { shopId } }));
  }

  async settings(shopId: string): Promise<DiarySettings> {
    return {
      limits: await this.limits(shopId),
      available: this.storage.ready,
      transcription: await this.transcriptionSettings(shopId),
      config: await this.diaryConfig.config(shopId),
    };
  }

  /** Estado do recurso na creche: há chave no servidor, está ligado e quem aceitou o aviso. */
  private async transcriptionSettings(shopId: string): Promise<TranscriptionSettings> {
    const shop = await this.prisma.shop.findUnique({
      where: { id: shopId },
      select: {
        transcriptionEnabled: true,
        transcriptionAcceptedAt: true,
        transcriptionAcceptedById: true,
      },
    });
    const who = shop?.transcriptionAcceptedById
      ? await this.prisma.user.findFirst({
          where: { id: shop.transcriptionAcceptedById, shopId },
          select: { name: true },
        })
      : null;
    return {
      available: this.transcriber.ready,
      enabled: shop?.transcriptionEnabled ?? false,
      acceptedAt: shop?.transcriptionAcceptedAt?.toISOString() ?? null,
      acceptedBy: who?.name ?? null,
    };
  }

  /**
   * Liga ou desliga a transcrição da creche (só o dono, conferido na rota). Ligar exige a chave no
   * servidor e grava quem aceitou o aviso e quando; desligar mantém o último aceite como histórico.
   */
  async setTranscription(p: Principal, enabled: boolean): Promise<TranscriptionSettings> {
    if (p.isDemo) throw demoReadOnly();
    if (enabled && !this.transcriber.ready) {
      throw new AppError(
        409,
        ERROR_CODES.TRANSCRIPTION_UNAVAILABLE,
        'A transcrição ainda não está disponível neste servidor. Peça à We Tech para cadastrar a chave do serviço',
      );
    }
    await this.prisma.shop.update({
      where: { id: p.shopId },
      data: enabled
        ? {
            transcriptionEnabled: true,
            transcriptionAcceptedById: p.userId,
            transcriptionAcceptedAt: this.clock.now(),
          }
        : { transcriptionEnabled: false },
    });
    return this.transcriptionSettings(p.shopId);
  }

  /** A equipe corrige o texto de um áudio que já tem texto (ou que falhou, para digitar à mão). */
  async editTranscript(p: Principal, mediaId: string, text: string): Promise<DiaryMedia> {
    if (p.isDemo) throw demoReadOnly();
    const media = await this.prisma.diaryMedia.findFirst({
      where: { id: mediaId, kind: 'audio', post: { shopId: p.shopId, deletedAt: null } },
      select: { id: true, transcriptState: true },
    });
    if (!media) throw notFound('Áudio');
    if (media.transcriptState !== 'pronta' && media.transcriptState !== 'falhou') {
      throw new AppError(
        409,
        ERROR_CODES.TRANSCRIPTION_UNAVAILABLE,
        'Este áudio não tem texto para corrigir',
      );
    }
    const row = await this.prisma.diaryMedia.update({
      where: { id: media.id },
      data: { transcript: text, transcriptState: 'pronta', transcribedAt: this.clock.now() },
      select: MEDIA_SELECT,
    });
    return toMedia(row);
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
    moment: DiaryMoment | null = null,
    audio: UploadedMedia | null = null,
  ): Promise<DiaryPost> {
    let keepAudioFile: string | null = null;
    try {
      if (p.isDemo) throw demoReadOnly();
      const limits = await this.limits(p.shopId);

      // PET-236: momento ou áudio desligado na configuração não entra em registro novo.
      const diaryConfig = await this.diaryConfig.config(p.shopId);
      if (moment && !diaryConfig[DIARY_MOMENT_CONFIG_KEY[moment]]) {
        throw new AppError(
          400,
          ERROR_CODES.DIARY_OPTION_OFF,
          `O momento "${DIARY_MOMENT_LABELS[moment]}" está desligado. Escolha outro momento ou poste como relato do dia`,
        );
      }
      if (audio && !diaryConfig.audioRecord) {
        throw new AppError(
          400,
          ERROR_CODES.DIARY_OPTION_OFF,
          'O áudio na postagem está desligado nesta creche. Poste sem o áudio ou ligue em Configuração',
        );
      }

      // Os limites valem antes de qualquer coisa ir para o bucket.
      const checked: { path: string; size: number; contentType: string }[] = [];
      for (const file of files) {
        checked.push({ ...file, contentType: await this.sniff(file.path) });
      }
      const refusal = checkDiaryLimits(checked, limits, audio !== null);
      if (refusal) throw invalidMedia(refusal);
      let audioFile: { path: string; size: number; contentType: string } | null = null;
      if (audio) {
        audioFile = { ...audio, contentType: await this.sniffAudio(audio.path) };
        const audioRefusal = checkAudioLimit(audio.size, limits);
        if (audioRefusal) throw invalidMedia(audioRefusal);
      }
      // O áudio vai por último: a posição dele fecha a lista de mídias do post.
      const toStore = audioFile ? [...checked, audioFile] : checked;

      // Só pede transcrição com a chave no servidor e o recurso ligado nesta creche.
      const shop = await this.prisma.shop.findUnique({
        where: { id: p.shopId },
        select: { transcriptionEnabled: true },
      });
      const transcribe = audioFile !== null && this.transcriber.ready && shop?.transcriptionEnabled === true && diaryConfig.audioTranscribe;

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
        for (const file of toStore) {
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
            moment,
            media: {
              create: uploaded.map((u, position) => {
                const isAudio = u.file === audioFile;
                return {
                  kind: isAudio ? 'audio' : diaryKindOf(u.file.contentType) === 'video' ? 'video' : 'foto',
                  objectKey: u.key,
                  url: u.url,
                  contentType: u.file.contentType,
                  sizeBytes: u.file.size,
                  position,
                  ...(isAudio && transcribe ? { transcriptState: 'pendente' as const } : {}),
                  ...(isAudio ? { tutorListens: diaryConfig.audioTutorListens } : {}),
                };
              }),
            },
            pets: { create: ids.map((petId) => ({ petId, shopId: p.shopId })) },
          },
          select: POST_SELECT,
        });
        const audioRow = audioFile && transcribe ? row.media.find((m) => m.kind === 'audio') : undefined;
        if (audioFile && audioRow) {
          // O post já está salvo e a resposta sai agora, com o áudio "pendente": a transcrição roda
          // fora do pedido e o arquivo temporário só é apagado quando ela termina.
          keepAudioFile = audioFile.path;
          this.startTranscription(audioRow.id, audioFile.path, audioFile.contentType);
        }
        return toPost(row);
      } catch (error) {
        // O banco não gravou: os arquivos novos não servem para nada.
        await this.removeAll(uploaded.map((u) => u.key));
        throw error;
      }
    } finally {
      const all = (audio ? [...files, audio] : files).filter((f) => f.path !== keepAudioFile);
      await Promise.all(all.map((f) => unlink(f.path).catch(() => undefined)));
    }
  }

  /** Transcrições em andamento (fora do pedido). Os testes esperam por elas com `idle()`. */
  private readonly jobs = new Set<Promise<void>>();

  private startTranscription(mediaId: string, path: string, contentType: string): void {
    const job: Promise<void> = this.transcribeAudio(mediaId, path, contentType)
      .catch(() => undefined)
      .finally(() => {
        this.jobs.delete(job);
        return unlink(path).catch(() => undefined);
      });
    this.jobs.add(job);
  }

  /** Espera as transcrições que estão rodando terminarem. */
  async idle(): Promise<void> {
    while (this.jobs.size > 0) await Promise.all([...this.jobs]);
  }

  /**
   * Áudio que ficou "pendente" por mais de 10 minutos (o processo caiu no meio da transcrição)
   * passa a "falhou": o áudio continua ouvível e a equipe pode digitar o texto.
   */
  @Cron('*/10 * * * *')
  async expireStaleTranscriptions(): Promise<number> {
    const cutoff = new Date(this.clock.now().getTime() - STALE_TRANSCRIPTION_MS);
    const done = await this.prisma.diaryMedia.updateMany({
      where: { kind: 'audio', transcriptState: 'pendente', createdAt: { lt: cutoff } },
      data: { transcriptState: 'falhou' },
    });
    return done.count;
  }

  /**
   * Pede o texto ao serviço externo (com uma nova tentativa) e grava o resultado. Falha nunca sobe:
   * o estado vira "falhou" e o áudio continua ouvível. Texto vazio (sem fala) deixa só o áudio.
   */
  private async transcribeAudio(mediaId: string, path: string, contentType: string): Promise<void> {
    let text: string | null = null;
    for (let attempt = 1; attempt <= TRANSCRIBE_ATTEMPTS && text === null; attempt++) {
      try {
        text = await this.transcriber.transcribe(path, contentType);
      } catch (error) {
        // Só o nome do erro: a mensagem do serviço pode trazer dados do pedido.
        this.logger.warn(`Transcrição falhou (tentativa ${attempt}): ${errorName(error)}`);
      }
    }
    const data =
      text === null
        ? { transcriptState: 'falhou' as const }
        : text === ''
          ? { transcriptState: 'nenhuma' as const }
          : { transcriptState: 'pronta' as const, transcript: text, transcribedAt: this.clock.now() };
    try {
      await this.prisma.diaryMedia.update({ where: { id: mediaId }, data });
    } catch (error) {
      this.logger.error(`Não gravou o estado da transcrição: ${errorName(error)}`);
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

  /** Tipo real do áudio pelos primeiros bytes; recusa o que não é um áudio aceito. */
  private async sniffAudio(path: string): Promise<string> {
    const handle = await open(path, 'r');
    try {
      const head = Buffer.alloc(16);
      const { bytesRead } = await handle.read(head, 0, 16, 0);
      const type = sniffAudioType(head.subarray(0, bytesRead));
      if (!type) throw invalidMedia('Só áudios WebM, MP4/M4A, MP3, OGG ou WAV são aceitos');
      return type;
    } finally {
      await handle.close();
    }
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

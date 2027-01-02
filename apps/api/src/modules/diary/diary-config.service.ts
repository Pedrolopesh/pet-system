import { Inject, Injectable } from '@nestjs/common';
import {
  DIARY_CONFIG_DEFAULT,
  DIARY_CONFIG_KEYS,
  DIARY_MOMENT_CONFIG_KEY,
  DIARY_MOMENTS,
  type DiaryConfig,
  type DiaryConfigChange,
  diaryConfigChanges,
  type DiaryConfigKey,
  diaryConfigOf,
  type DiaryConfigReview,
  type DiaryConfigSaveInput,
  type DiaryConfigState,
  type DiaryMoment,
  type DiarySummary,
  type DiarySummaryPet,
  ERROR_CODES,
  serviceKindOf,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Transcriber } from '../transcription/transcriber.js';

const CONFIG_SELECT = {
  momentPasseio: true,
  momentEsteira: true,
  momentAlmoco: true,
  momentDescanso: true,
  momentBanho: true,
  audioRecord: true,
  audioTranscribe: true,
  audioTutorListens: true,
  offSince: true,
} as const;

const asOffSince = (v: unknown): Partial<Record<DiaryConfigKey, string>> => {
  const out: Partial<Record<DiaryConfigKey, string>> = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of DIARY_CONFIG_KEYS) {
      const at = (v as Record<string, unknown>)[k];
      if (typeof at === 'string') out[k] = at;
    }
  }
  return out;
};

/** Tipo do registro de uma postagem: áudio, vídeo, foto ou, sem mídia, relato. */
const postKind = (kinds: Set<string>): 'audio' | 'video' | 'foto' | 'relato' =>
  kinds.has('audio') ? 'audio' : kinds.has('video') ? 'video' : kinds.has('foto') ? 'foto' : 'relato';

/**
 * Configuração de momentos e áudio do diário (PET-236) e o resumo do dia por pet. Sem linha na tabela
 * vale o padrão (tudo ligado). O resumo só lê o que o dia aberto, as postagens e o banho já gravaram.
 */
@Injectable()
export class DiaryConfigService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(Transcriber) private readonly transcriber: Transcriber,
  ) {}

  async config(shopId: string): Promise<DiaryConfig> {
    const row = await this.prisma.shopDiaryConfig.findUnique({ where: { shopId }, select: CONFIG_SELECT });
    return diaryConfigOf(row);
  }

  async state(shopId: string): Promise<DiaryConfigState> {
    const row = await this.prisma.shopDiaryConfig.findUnique({ where: { shopId }, select: CONFIG_SELECT });
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId }, select: { transcriptionEnabled: true } });
    return {
      config: diaryConfigOf(row),
      defaults: { ...DIARY_CONFIG_DEFAULT },
      offSince: asOffSince(row?.offSince),
      transcriptionReady: this.transcriber.ready && shop?.transcriptionEnabled === true,
    };
  }

  /** Passo de conferir: o que muda em relação ao que está salvo. Não grava nada. */
  async review(shopId: string, next: DiaryConfig): Promise<DiaryConfigReview> {
    return { changes: diaryConfigChanges(await this.config(shopId), next) };
  }

  /**
   * Grava a configuração. Só passa com a conferência: `reviewed` tem de ser exatamente o que muda
   * agora. Uma única escrita: se falhar, continua valendo a configuração anterior.
   */
  async save(p: Principal, input: DiaryConfigSaveInput): Promise<DiaryConfigState> {
    if (p.isDemo) {
      throw new AppError(403, ERROR_CODES.DEMO_READ_ONLY, 'Na loja de demonstração isso fica desligado');
    }
    const row = await this.prisma.shopDiaryConfig.findUnique({ where: { shopId: p.shopId }, select: CONFIG_SELECT });
    const changes: DiaryConfigChange[] = diaryConfigChanges(diaryConfigOf(row), input.config);
    if (changes.length === 0) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Nada mudou. Altere uma opção antes de salvar');
    }
    const seen = new Set(input.reviewed);
    const same = changes.length === seen.size && changes.every((c) => seen.has(c.key));
    if (!same) {
      throw new AppError(
        409,
        ERROR_CODES.DIARY_CONFIG_NOT_REVIEWED,
        'Confira o que vai mudar antes de salvar. A configuração mudou desde a última conferência',
      );
    }
    const offSince = asOffSince(row?.offSince);
    const now = this.clock.now().toISOString();
    for (const c of changes) {
      if (c.to) delete offSince[c.key];
      else offSince[c.key] = now;
    }
    await this.prisma.shopDiaryConfig.upsert({
      where: { shopId: p.shopId },
      create: { shopId: p.shopId, ...input.config, offSince },
      update: { ...input.config, offSince },
    });
    return this.state(p.shopId);
  }

  /** Resumo do dia (tela 04): uma linha por pet, com totais que vêm só do que foi gravado. */
  async summary(shopId: string, day?: string): Promise<DiarySummary> {
    const tz = this.env.SHOP_TIMEZONE;
    const theDay = day ?? localDay(this.clock.now(), tz);
    const from = startOfLocalDay(new Date(`${theDay}T12:00:00Z`), tz);
    const to = new Date(from.getTime() + 86_400_000);
    const config = await this.config(shopId);

    const [visits, posts] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          shopId,
          status: { notIn: ['cancelado', 'faltou'] },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
        select: {
          petId: true,
          arrivedAt: true,
          startedAt: true,
          service: { select: { serviceLine: true, occupiesSlot: true, performerRole: true } },
          pet: { select: { id: true, name: true, species: true, breed: true, size: true } },
        },
      }),
      this.prisma.diaryPost.findMany({
        where: { shopId, deletedAt: null, day: theDay },
        select: {
          createdAt: true,
          moment: true,
          media: { select: { id: true, kind: true, transcriptState: true } },
          pets: { select: { pet: { select: { id: true, name: true, species: true, breed: true, size: true } } } },
        },
      }),
    ]);

    type PetRow = { id: string; name: string; species: string; breed: string; size: string | null };
    type Acc = {
      pet: PetRow;
      arrivals: Date[];
      baths: Date[];
      posts: { at: Date; moment: DiaryMoment | null; kinds: Set<string> }[];
    };
    const byPet = new Map<string, Acc>();
    const touch = (pet: PetRow): Acc => {
      let acc = byPet.get(pet.id);
      if (!acc) {
        acc = { pet, arrivals: [], baths: [], posts: [] };
        byPet.set(pet.id, acc);
      }
      return acc;
    };
    for (const v of visits) {
      const kind = serviceKindOf(v.service);
      // Transporte e serviços que não são creche, hotel nem banho não entram no diário.
      if (kind === null) continue;
      const acc = touch(v.pet);
      // Só conta o que foi gravado neste dia: a hospedagem que cruza o dia traz o pet para a lista,
      // mas a chegada de sexta não é registro de sábado.
      const inDay = (d: Date | null): d is Date => d !== null && d >= from && d < to;
      if (inDay(v.arrivedAt)) acc.arrivals.push(v.arrivedAt);
      if (kind === 'banho' && inDay(v.startedAt)) acc.baths.push(v.startedAt);
    }
    const audioDone = new Set<string>();
    for (const post of posts) {
      const kinds = new Set(post.media.map((m) => m.kind));
      for (const m of post.media) if (m.kind === 'audio' && m.transcriptState === 'pronta') audioDone.add(m.id);
      for (const l of post.pets) touch(l.pet).posts.push({ at: post.createdAt, moment: post.moment, kinds });
    }

    const momentsTotal =
      DIARY_MOMENTS.filter((m) => config[DIARY_MOMENT_CONFIG_KEY[m]]).length + (config.momentBanho ? 1 : 0);

    const pets: DiarySummaryPet[] = [...byPet.values()]
      .map((acc): DiarySummaryPet => {
        const events: { at: Date; kind: DiarySummaryPet['lastRecordKind']; moment: DiarySummaryPet['lastMoment'] }[] = [
          ...acc.arrivals.map((at) => ({ at, kind: 'chegada' as const, moment: 'entrada' as const })),
          ...acc.baths.map((at) => ({ at, kind: 'banho' as const, moment: 'banho' as const })),
          ...acc.posts.map((p) => ({
            at: p.at,
            kind: postKind(p.kinds),
            moment: p.moment,
          })),
        ].sort((a, b) => b.at.getTime() - a.at.getTime());
        const last = events[0];
        const done = new Set<string>();
        for (const p of acc.posts) if (p.moment && config[DIARY_MOMENT_CONFIG_KEY[p.moment]]) done.add(p.moment);
        if (config.momentBanho && acc.baths.length > 0) done.add('banho');
        return {
          petId: acc.pet.id,
          name: acc.pet.name,
          breed: acc.pet.breed || null,
          species: acc.pet.species,
          size: acc.pet.size,
          records: acc.arrivals.length + acc.posts.length + acc.baths.length,
          breakdown: { arrival: acc.arrivals.length, posts: acc.posts.length, bath: acc.baths.length },
          momentsDone: done.size,
          momentsTotal,
          lastMoment: last?.moment ?? null,
          lastRecordAt: last?.at.toISOString() ?? null,
          lastRecordKind: last?.kind ?? null,
          hasReport: acc.posts.length > 0,
          hasAudio: acc.posts.some((p) => p.kinds.has('audio')),
          hasBath: acc.baths.length > 0,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.petId.localeCompare(b.petId));

    const withReport = pets.filter((x) => x.hasReport).length;
    return {
      day: theDay,
      totals: { pets: pets.length, withReport, withoutReport: pets.length - withReport, audiosTranscribed: audioDone.size },
      pets,
    };
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CarForecastInput,
  type CarState,
  type CarStatus,
  ERROR_CODES,
  type TransportNoticeKind,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationOutboxService } from '../notifications/outbox.service.js';
import { NotificationPushService } from '../notifications/push.service.js';
import { localDayStart } from './transport.rules.js';

const ORDER: CarState[] = ['aguardando', 'saiu', 'pegou', 'entregou'];
const ACTIVE = { notIn: ['cancelado', 'faltou'] as Array<'cancelado' | 'faltou'> };

const SELECT = {
  id: true,
  shopId: true,
  clientId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  withTransport: true,
  carState: true,
  carLeftAt: true,
  carPickedAt: true,
  carDroppedAt: true,
  pickupForecastAt: true,
  dropoffForecastAt: true,
  createdAt: true,
  pet: { select: { name: true } },
} as const;

const MESSAGES: Record<TransportNoticeKind, (pet: string, extra: string) => { subject: string; text: string }> = {
  carro_saiu: (pet) => ({
    subject: 'O carro saiu',
    text: `O carro da creche saiu para a rota de hoje. ${pet} está na lista de paradas.`,
  }),
  faltam_paradas: (pet, extra) => ({
    subject: `Faltam ${extra} paradas`,
    text: `O carro está a ${extra} paradas de ${pet}. Deixe o pet pronto para a busca.`,
  }),
  atraso: (pet, extra) => ({
    subject: 'O carro está atrasado',
    text: `O carro está com ${extra} minutos de atraso para ${pet}. Avisamos assim que ele chegar.`,
  }),
};

type Row = {
  id: string;
  shopId: string;
  clientId: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  withTransport: boolean;
  carState: CarState;
  carLeftAt: Date | null;
  carPickedAt: Date | null;
  carDroppedAt: Date | null;
  pickupForecastAt: Date | null;
  dropoffForecastAt: Date | null;
  createdAt: Date;
  pet: { name: string };
};

/**
 * Estado do carro por atendimento (PET-197) e os avisos ao tutor: carro saiu, faltam 2 paradas
 * (uma vez por tutor) e atraso. O aviso vai por push em todos os aparelhos da loja; sem push
 * ativo, por e-mail. Tudo filtra pela loja.
 */
@Injectable()
export class CarService {
  private readonly logger = new Logger('Carro');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(NotificationPushService) private readonly push: NotificationPushService,
    @Inject(NotificationOutboxService) private readonly outbox: NotificationOutboxService,
  ) {}

  private async load(shopId: string, id: string): Promise<Row> {
    const row = await this.prisma.appointment.findFirst({ where: { id, shopId }, select: SELECT });
    if (!row) throw notFound('Atendimento');
    return row;
  }

  private async lateLimit(shopId: string): Promise<{ late: number; warn: number; email: boolean }> {
    const s = await this.prisma.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: { transportLateMinutes: true, transportWarnStops: true, transportEmailWithoutPush: true },
    });
    return { late: s.transportLateMinutes, warn: s.transportWarnStops, email: s.transportEmailWithoutPush };
  }

  /** Paradas do mesmo dia e da mesma loja, na ordem marcada, que vêm antes e ainda não foram pegas. */
  private async stopsBefore(row: Row): Promise<number> {
    const tz = this.env.SHOP_TIMEZONE;
    const day = localDay(row.startsAt, tz);
    const from = localDayStart(day, tz);
    const next = new Date(`${day}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const to = localDayStart(next.toISOString().slice(0, 10), tz);
    const peers = await this.prisma.appointment.findMany({
      where: { shopId: row.shopId, withTransport: true, status: ACTIVE, startsAt: { gte: from, lt: to } },
      select: { id: true, startsAt: true, createdAt: true, carState: true },
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    const idx = peers.findIndex((p) => p.id === row.id);
    return peers.slice(0, Math.max(idx, 0)).filter((p) => p.carState === 'aguardando' || p.carState === 'saiu').length;
  }

  private toStatus(row: Row, stopsBefore: number, lateLimit: number): CarStatus {
    const pickup = row.pickupForecastAt ?? row.startsAt;
    const dropoff = row.dropoffForecastAt ?? row.endsAt;
    const now = this.clock.now();
    let late: number | null = null;
    // Atraso aberto: o carro ainda não chegou e a previsão já passou do limite.
    const open = row.carState === 'aguardando' || row.carState === 'saiu' ? pickup : row.carState === 'pegou' ? dropoff : null;
    if (open) {
      const mins = Math.floor((now.getTime() - open.getTime()) / 60_000);
      if (mins >= lateLimit) late = mins;
    }
    return {
      appointmentId: row.id,
      petName: row.pet.name,
      carState: row.carState,
      pickupForecastAt: pickup.toISOString(),
      dropoffForecastAt: dropoff.toISOString(),
      carLeftAt: row.carLeftAt?.toISOString() ?? null,
      carPickedAt: row.carPickedAt?.toISOString() ?? null,
      carDroppedAt: row.carDroppedAt?.toISOString() ?? null,
      stopsBefore,
      lateMinutes: late,
    };
  }

  async status(shopId: string, id: string): Promise<CarStatus> {
    const row = await this.load(shopId, id);
    const { late } = await this.lateLimit(shopId);
    return this.toStatus(row, await this.stopsBefore(row), late);
  }

  /** Estado do carro de hoje para um tutor (portal, telas 10 e 11): só os pets dele, só da loja dele. */
  async forTutor(shopId: string, clientId: string): Promise<CarStatus[]> {
    const tz = this.env.SHOP_TIMEZONE;
    const day = localDay(this.clock.now(), tz);
    const from = localDayStart(day, tz);
    const next = new Date(`${day}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const to = localDayStart(next.toISOString().slice(0, 10), tz);
    const rows = await this.prisma.appointment.findMany({
      where: { shopId, clientId, withTransport: true, status: ACTIVE, startsAt: { gte: from, lt: to } },
      select: SELECT,
      orderBy: { startsAt: 'asc' },
    });
    const { late } = await this.lateLimit(shopId);
    return Promise.all(rows.map(async (r) => this.toStatus(r, await this.stopsBefore(r), late)));
  }

  /** Previsão de busca e de entrega ajustável na agenda. */
  async setForecast(shopId: string, id: string, input: CarForecastInput): Promise<CarStatus> {
    await this.load(shopId, id);
    await this.prisma.appointment.update({
      where: { id },
      data: {
        ...(input.pickupForecastAt ? { pickupForecastAt: new Date(input.pickupForecastAt) } : {}),
        ...(input.dropoffForecastAt ? { dropoffForecastAt: new Date(input.dropoffForecastAt) } : {}),
      },
    });
    return this.status(shopId, id);
  }

  /** A equipe avança o estado do carro (saiu, pegou, entregou) e os avisos saem. Só para frente. */
  async advance(shopId: string, id: string, state: Exclude<CarState, 'aguardando'>): Promise<CarStatus> {
    const row = await this.load(shopId, id);
    if (!row.withTransport || row.status === 'cancelado' || row.status === 'faltou')
      throw new AppError(409, ERROR_CODES.VALIDATION_ERROR, 'Este atendimento não tem transporte ativo.');
    if (ORDER.indexOf(state) <= ORDER.indexOf(row.carState))
      throw new AppError(409, ERROR_CODES.STOP_ALREADY_MARKED, 'O carro já passou por este estado.');
    const now = this.clock.now();
    const { count } = await this.prisma.appointment.updateMany({
      where: { id, shopId, carState: row.carState },
      data: {
        carState: state,
        ...(state === 'saiu' ? { carLeftAt: now } : {}),
        ...(state === 'pegou' ? { carPickedAt: now } : {}),
        ...(state === 'entregou' ? { carDroppedAt: now } : {}),
      },
    });
    if (count !== 1) throw new AppError(409, ERROR_CODES.STOP_ALREADY_MARKED, 'O carro já passou por este estado.');
    const limits = await this.lateLimit(shopId);

    if (state === 'saiu') await this.notify(row, 'carro_saiu', '');
    // Atraso: a marcação da equipe contra a previsão (busca na ida, entrega na volta).
    const forecast = state === 'pegou' ? (row.pickupForecastAt ?? row.startsAt) : state === 'entregou' ? (row.dropoffForecastAt ?? row.endsAt) : null;
    if (forecast) {
      const mins = Math.floor((now.getTime() - forecast.getTime()) / 60_000);
      if (mins >= limits.late) await this.notify(row, 'atraso', String(mins));
    }
    await this.warnWaiting(shopId, row, limits.warn);
    return this.status(shopId, id);
  }

  /**
   * Marcação do motorista: leva o carro do atendimento ao estado novo e dispara os avisos.
   * Estado que já passou (ou atendimento sem transporte ativo) é ignorado, sem erro para o motorista.
   */
  async advanceQuietly(shopId: string, id: string, state: Exclude<CarState, 'aguardando'>): Promise<void> {
    try {
      await this.advance(shopId, id, state);
    } catch (e) {
      if (e instanceof AppError && e.getStatus() === 409) return;
      throw e;
    }
  }

  /** "Faltam N paradas": quando restam N (padrão 2) antes da do tutor, uma vez por tutor. */
  private async warnWaiting(shopId: string, changed: Row, warn: number): Promise<void> {
    const tz = this.env.SHOP_TIMEZONE;
    const day = localDay(changed.startsAt, tz);
    const from = localDayStart(day, tz);
    const next = new Date(`${day}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const to = localDayStart(next.toISOString().slice(0, 10), tz);
    const waiting = await this.prisma.appointment.findMany({
      where: { shopId, withTransport: true, status: ACTIVE, startsAt: { gte: from, lt: to }, carState: { in: ['aguardando', 'saiu'] } },
      select: SELECT,
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    // Quantas paradas ainda não pegas vêm antes de cada tutor (as já pegas saem da conta).
    for (const [i, row] of waiting.entries()) {
      if (i === warn) await this.notify(row, 'faltam_paradas', String(i));
    }
  }

  /** Grava o evento (um por atendimento e tipo; um tutor não recebe "faltam" duas vezes no dia) e envia. */
  private async notify(row: Row, kind: TransportNoticeKind, extra: string): Promise<void> {
    if (kind === 'faltam_paradas') {
      const tz = this.env.SHOP_TIMEZONE;
      const day = localDay(row.startsAt, tz);
      const from = localDayStart(day, tz);
      const sentToday = await this.prisma.transportNotice.count({
        where: { shopId: row.shopId, clientId: row.clientId, kind, createdAt: { gte: from } },
      });
      if (sentToday > 0) return;
    }
    let noticeId: string;
    try {
      noticeId = (
        await this.prisma.transportNotice.create({
          data: { shopId: row.shopId, clientId: row.clientId, appointmentId: row.id, kind },
          select: { id: true },
        })
      ).id;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return;
      throw e;
    }
    const message = MESSAGES[kind](row.pet.name, extra);
    const [subs, client, limits] = await Promise.all([
      this.prisma.pushSubscription.findMany({ where: { shopId: row.shopId, clientId: row.clientId } }),
      this.prisma.client.findFirst({ where: { id: row.clientId, shopId: row.shopId }, select: { email: true } }),
      this.lateLimit(row.shopId),
    ]);
    let channel = 'nenhum';
    let devices = 0;
    if (this.push.enabled && subs.length > 0) {
      const payload = JSON.stringify({ title: message.subject, body: message.text });
      const results = await Promise.allSettled(
        subs.map((s) =>
          this.push.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload),
        ),
      );
      devices = results.filter((r) => r.status === 'fulfilled').length;
      if (devices > 0) channel = 'push';
    }
    // Sem push ativo (ou todos falharam), o aviso vai por e-mail.
    if (channel === 'nenhum' && limits.email && client?.email) {
      await this.outbox.send(row.shopId, { to: client.email, ...message });
      channel = 'email';
    }
    if (channel === 'nenhum') this.logger.warn(`Aviso ${kind} sem canal (sem push e sem e-mail)`);
    await this.prisma.transportNotice.update({ where: { id: noticeId }, data: { channel, devices } });
  }
}

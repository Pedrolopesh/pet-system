import { Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type TransportLeg,
  type TransportRoute,
  type TransportSettings,
  type TransportSettingsInput,
  type TransportStop,
  type TransportStopStatus,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  forecastStops,
  legWindow,
  localDayStart,
  orderForRoute,
  resolveAddress,
  windowInstant,
} from './transport.rules.js';

const SETTINGS_SELECT = {
  transportPickupStart: true,
  transportPickupEnd: true,
  transportReturnStart: true,
  transportReturnEnd: true,
  transportMinutesPerStop: true,
  transportWarnStops: true,
  transportLateMinutes: true,
} satisfies Prisma.ShopSelect;

type SettingsRow = Prisma.ShopGetPayload<{ select: typeof SETTINGS_SELECT }>;

const toSettings = (row: SettingsRow): TransportSettings => ({
  pickupStart: row.transportPickupStart,
  pickupEnd: row.transportPickupEnd,
  returnStart: row.transportReturnStart,
  returnEnd: row.transportReturnEnd,
  minutesPerStop: row.transportMinutesPerStop,
  warnStops: row.transportWarnStops,
  lateMinutes: row.transportLateMinutes,
});

const STOP_SELECT = {
  id: true,
  appointmentId: true,
  position: true,
  status: true,
  actualAt: true,
  appointment: {
    select: {
      status: true,
      withTransport: true,
      client: { select: { id: true, name: true, createdAt: true, pickupAddress: true } },
      pet: { select: { id: true, name: true, pickupAddress: true } },
    },
  },
} satisfies Prisma.TransportStopSelect;

type StopRow = Prisma.TransportStopGetPayload<{ select: typeof STOP_SELECT }>;

/** Atendimento que entra na rota: marcado com transporte e ainda não cancelado nem faltou. */
const ELIGIBLE = (a: { status: string; withTransport: boolean }): boolean =>
  a.withTransport && a.status !== 'cancelado' && a.status !== 'faltou';

@Injectable()
export class TransportService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async settings(shopId: string): Promise<TransportSettings> {
    const row = await this.prisma.shop.findUnique({ where: { id: shopId }, select: SETTINGS_SELECT });
    if (!row) throw notFound('Loja');
    return toSettings(row);
  }

  /** Só dono e gerente editam (a rota exige manageShop); valida a janela já mesclada. */
  async setSettings(shopId: string, input: TransportSettingsInput): Promise<TransportSettings> {
    const current = await this.settings(shopId);
    const merged: TransportSettings = {
      pickupStart: input.pickupStart ?? current.pickupStart,
      pickupEnd: input.pickupEnd ?? current.pickupEnd,
      returnStart: input.returnStart ?? current.returnStart,
      returnEnd: input.returnEnd ?? current.returnEnd,
      minutesPerStop: input.minutesPerStop ?? current.minutesPerStop,
      warnStops: input.warnStops ?? current.warnStops,
      lateMinutes: input.lateMinutes ?? current.lateMinutes,
    };
    if (merged.pickupStart >= merged.pickupEnd)
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'O fim da ida precisa ser depois do início');
    if (merged.returnStart >= merged.returnEnd)
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'O fim da volta precisa ser depois do início');
    const data: Record<string, unknown> = {};
    if (input.pickupStart !== undefined) data.transportPickupStart = input.pickupStart;
    if (input.pickupEnd !== undefined) data.transportPickupEnd = input.pickupEnd;
    if (input.returnStart !== undefined) data.transportReturnStart = input.returnStart;
    if (input.returnEnd !== undefined) data.transportReturnEnd = input.returnEnd;
    if (input.minutesPerStop !== undefined) data.transportMinutesPerStop = input.minutesPerStop;
    if (input.warnStops !== undefined) data.transportWarnStops = input.warnStops;
    if (input.lateMinutes !== undefined) data.transportLateMinutes = input.lateMinutes;
    if (!Object.keys(data).length) return current;
    const row = await this.prisma.shop.update({ where: { id: shopId }, data, select: SETTINGS_SELECT });
    return toSettings(row);
  }

  /** Rota do dia: gera a partir dos atendimentos com transporte se ainda não existe. */
  async getRoute(shopId: string, day: string, leg: TransportLeg): Promise<TransportRoute> {
    const settings = await this.settings(shopId);
    let stops = await this.loadStops(shopId, day, leg);
    if (stops.length === 0) {
      stops = await this.buildRoute(shopId, day, leg);
    } else {
      // Cancelamento ou retirada da marca tira a parada da rota.
      const stale = stops.filter((s) => !ELIGIBLE(s.appointment));
      if (stale.length) {
        await this.prisma.transportStop.deleteMany({
          where: { shopId, day, leg, id: { in: stale.map((s) => s.id) } },
        });
        stops = await this.loadStops(shopId, day, leg);
      }
    }
    return this.toRoute(day, leg, settings, stops);
  }

  /** Marca uma parada e grava a hora real (pulada não tem hora). Devolve a rota inteira. */
  async markStop(shopId: string, id: string, status: TransportStopStatus): Promise<TransportRoute> {
    const stop = await this.prisma.transportStop.findFirst({
      where: { id, shopId },
      select: { id: true, day: true, leg: true },
    });
    if (!stop) throw notFound('Parada');
    const allowed: Record<TransportLeg, TransportStopStatus[]> = {
      ida: ['peguei', 'pulada'],
      volta: ['entreguei', 'pulada'],
    };
    if (!allowed[stop.leg].includes(status))
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        stop.leg === 'ida' ? 'Na ida, marque peguei ou pulada.' : 'Na volta, marque entreguei ou pulada.',
      );
    await this.prisma.transportStop.update({
      where: { id },
      data: {
        status,
        actualAt: status === 'pulada' ? null : this.clock.now(),
      },
    });
    return this.getRoute(shopId, stop.day, stop.leg);
  }

  /** Reordena a rota: os ids têm de ser exatamente os da rota, sem repetir. */
  async reorder(
    shopId: string,
    day: string,
    leg: TransportLeg,
    stopIds: string[],
  ): Promise<TransportRoute> {
    const stops = await this.loadStops(shopId, day, leg);
    const ids = new Set(stops.map((s) => s.id));
    if (stopIds.length !== stops.length || new Set(stopIds).size !== stopIds.length || stopIds.some((id) => !ids.has(id)))
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'A ordem precisa ter todas as paradas da rota, sem repetir.');
    await this.prisma.$transaction(
      stopIds.map((id, i) => this.prisma.transportStop.update({ where: { id }, data: { position: i + 1 } })),
    );
    return this.getRoute(shopId, day, leg);
  }

  private async loadStops(shopId: string, day: string, leg: TransportLeg): Promise<StopRow[]> {
    return this.prisma.transportStop.findMany({
      where: { shopId, day, leg },
      select: STOP_SELECT,
      orderBy: { position: 'asc' },
    });
  }

  /** Gera as paradas do dia a partir dos atendimentos marcados com transporte. */
  private async buildRoute(shopId: string, day: string, leg: TransportLeg): Promise<StopRow[]> {
    const tz = this.env.SHOP_TIMEZONE;
    const from = localDayStart(day, tz);
    const nextDay = new Date(`${day}T12:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const to = localDayStart(nextDay.toISOString().slice(0, 10), tz);
    const appointments = await this.prisma.appointment.findMany({
      where: { shopId, withTransport: true, startsAt: { gte: from, lt: to } },
      select: {
        id: true,
        status: true,
        withTransport: true,
        client: { select: { id: true, createdAt: true } },
      },
      orderBy: { startsAt: 'asc' },
    });
    const candidates = appointments
      .filter((a) => ELIGIBLE(a))
      .map((a) => ({ appointmentId: a.id, clientCreatedAt: a.client.createdAt }));
    if (!candidates.length) return [];
    const history = await this.lastHistory(shopId, day, leg);
    const ordered = orderForRoute(candidates, history);
    await this.prisma.$transaction(
      ordered.map((c, i) =>
        this.prisma.transportStop.create({
          data: { shopId, day, leg, appointmentId: c.appointmentId, position: i + 1 },
        }),
      ),
    );
    return this.loadStops(shopId, day, leg);
  }

  /** Ordem do último dia anterior com rota da mesma perna; null sem histórico. */
  private async lastHistory(shopId: string, day: string, leg: TransportLeg): Promise<string[] | null> {
    const rows = await this.prisma.transportStop.findMany({
      where: { shopId, leg, day: { lt: day } },
      select: { day: true, appointmentId: true },
      orderBy: [{ day: 'desc' }, { position: 'asc' }],
      take: 200,
    });
    if (!rows.length) return null;
    const firstDay = rows[0]!.day;
    return rows.filter((r) => r.day === firstDay).map((r) => r.appointmentId);
  }

  private toRoute(day: string, leg: TransportLeg, settings: TransportSettings, stops: StopRow[]): TransportRoute {
    const tz = this.env.SHOP_TIMEZONE;
    const window = legWindow(settings, leg);
    const forecasts = forecastStops(
      stops.map((s) => ({ position: s.position, status: s.status, actualAt: s.actualAt })),
      windowInstant(day, window.start, tz),
      windowInstant(day, window.end, tz),
      settings.minutesPerStop,
      settings.lateMinutes,
      settings.warnStops,
    );
    return {
      day,
      leg,
      settings,
      stops: stops.map((s, i) => ({
        id: s.id,
        appointmentId: s.appointmentId,
        position: s.position,
        status: s.status,
        address: resolveAddress(s.appointment.pet.pickupAddress, s.appointment.client.pickupAddress),
        petName: s.appointment.pet.name,
        clientName: s.appointment.client.name,
        estimatedAt: forecasts[i]?.estimatedAt?.toISOString() ?? null,
        actualAt: s.actualAt?.toISOString() ?? null,
        warn: forecasts[i]?.warn ?? false,
        late: forecasts[i]?.late ?? false,
      })),
    };
  }
}

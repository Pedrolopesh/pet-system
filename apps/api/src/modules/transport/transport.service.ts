import { Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type TransportLeg,
  type TransportRoute,
  type TransportSettings,
  type TransportSettingsInput,
  type TransportStopStatus,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CarService } from './car.service.js';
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
  transportOrderRoles: true,
  transportEmailWithoutPush: true,
  transportGoEarly: true,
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
  orderRoles: row.transportOrderRoles as TransportSettings['orderRoles'],
  emailWithoutPush: row.transportEmailWithoutPush,
  // PET-279: a ordem é sempre travada; o motorista não marca fora da vez.
  goEarly: false,
});

const STOP_SELECT = {
  id: true,
  appointmentId: true,
  position: true,
  status: true,
  actualAt: true,
  skipReason: true,
  appointment: {
    select: {
      status: true,
      withTransport: true,
      client: { select: { id: true, name: true, createdAt: true, pickupAddress: true } },
      pet: { select: { id: true, name: true, species: true, pickupAddress: true } },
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
    @Inject(CarService) private readonly car: CarService,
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
      orderRoles: input.orderRoles ?? current.orderRoles,
      emailWithoutPush: input.emailWithoutPush ?? current.emailWithoutPush,
      goEarly: false,
    };
    if (merged.pickupStart >= merged.pickupEnd)
      throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'O fim da ida precisa ser depois do início');
    if (merged.returnStart >= merged.returnEnd)
      throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'O fim da volta precisa ser depois do início');
    const data: Record<string, unknown> = {};
    if (input.pickupStart !== undefined) data.transportPickupStart = input.pickupStart;
    if (input.pickupEnd !== undefined) data.transportPickupEnd = input.pickupEnd;
    if (input.returnStart !== undefined) data.transportReturnStart = input.returnStart;
    if (input.returnEnd !== undefined) data.transportReturnEnd = input.returnEnd;
    if (input.minutesPerStop !== undefined) data.transportMinutesPerStop = input.minutesPerStop;
    if (input.warnStops !== undefined) data.transportWarnStops = input.warnStops;
    if (input.lateMinutes !== undefined) data.transportLateMinutes = input.lateMinutes;
    if (input.orderRoles !== undefined) data.transportOrderRoles = input.orderRoles;
    if (input.emailWithoutPush !== undefined) data.transportEmailWithoutPush = input.emailWithoutPush;
    if (!Object.keys(data).length) return current;
    const row = await this.prisma.shop.update({ where: { id: shopId }, data, select: SETTINGS_SELECT });
    return toSettings(row);
  }

  /** Rota do dia: reconcilia com os atendimentos do dia a cada leitura (entra quem chegou depois). */
  async getRoute(shopId: string, day: string, leg: TransportLeg): Promise<TransportRoute> {
    const settings = await this.settings(shopId);
    const stops = await this.reconcileRoute(shopId, day, leg);
    const suggested = await this.isSuggested(shopId, day, leg, stops);
    const departure = await this.prisma.transportDeparture.findUnique({
      where: { shopId_day_leg: { shopId, day, leg } },
      select: { departedAt: true },
    });
    return this.toRoute(day, leg, settings, stops, suggested, departure?.departedAt ?? null);
  }

  /**
   * "Saí da creche": só grava a hora da saída (a primeira vale). Não trava a rota nem entra
   * na previsão, que segue a janela e a última parada concluída.
   */
  async recordDeparture(shopId: string, driverId: string, leg: TransportLeg): Promise<TransportRoute> {
    const day = localDay(this.clock.now(), this.env.SHOP_TIMEZONE);
    const created = await this.prisma.transportDeparture.createMany({
      data: [{ shopId, day, leg, driverId, departedAt: this.clock.now() }],
      skipDuplicates: true,
    });
    // Na ida, "Saí da creche" põe o carro dos pets da rota como "saiu" (o aviso ao tutor sai daí).
    if (created.count === 1 && leg === 'ida') {
      const pending = await this.prisma.transportStop.findMany({
        where: { shopId, day, leg, status: 'pendente' },
        select: { appointmentId: true },
        orderBy: { position: 'asc' },
      });
      for (const s of pending) await this.car.advanceQuietly(shopId, s.appointmentId, 'saiu');
    }
    return this.getRoute(shopId, day, leg);
  }

  /**
   * Marca uma parada e grava a hora real (pulada não tem hora e leva o motivo). Só o motorista
   * chama. Com "Ir antes" desligado, só a primeira parada pendente da ordem pode ser marcada.
   * Devolve a rota inteira.
   */
  async markStop(
    shopId: string,
    id: string,
    status: TransportStopStatus,
    reason?: string,
  ): Promise<TransportRoute> {
    const stop = await this.prisma.transportStop.findFirst({
      where: { id, shopId },
      select: { id: true, day: true, leg: true, status: true, position: true, appointmentId: true },
    });
    if (!stop) throw notFound('Parada');
    if (status === 'pulada' && !reason?.trim())
      throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'Diga o motivo de pular a parada.');
    // A ordem é sempre da creche: só a primeira parada pendente pode ser marcada.
    const earlier = await this.prisma.transportStop.count({
      where: { shopId, day: stop.day, leg: stop.leg, status: 'pendente', position: { lt: stop.position } },
    });
    if (earlier > 0)
      throw new AppError(409, ERROR_CODES.VALIDATION_ERROR, 'A creche travou a ordem: marque a próxima parada da lista.');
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
    // Só a primeira marcação vale: marcar de novo não sobrescreve a hora real nem a âncora.
    if (stop.status !== 'pendente')
      throw new AppError(409, ERROR_CODES.STOP_ALREADY_MARKED, 'Esta parada já foi marcada.');
    const { count } = await this.prisma.transportStop.updateMany({
      where: { id, shopId, status: 'pendente' },
      data: {
        status,
        actualAt: status === 'pulada' ? null : this.clock.now(),
        skipReason: status === 'pulada' ? reason!.trim().slice(0, 300) : null,
      },
    });
    if (count !== 1) throw new AppError(409, ERROR_CODES.STOP_ALREADY_MARKED, 'Esta parada já foi marcada.');
    // O motorista é a fonte do estado do carro que o tutor lê (o status do atendimento não muda).
    if (status !== 'pulada')
      await this.car.advanceQuietly(shopId, stop.appointmentId, status === 'peguei' ? 'pegou' : 'entregou');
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

  /**
   * Reconcilia a rota com os atendimentos do dia: tira parada de atendimento cancelado ou sem a
   * marca e acrescenta os elegíveis que ainda não estão nela (mantendo as posições existentes).
   * Dois primeiros acessos ao mesmo tempo esbarram na chave única: a segunda leitura vence.
   */
  private async reconcileRoute(shopId: string, day: string, leg: TransportLeg): Promise<StopRow[]> {
    const tz = this.env.SHOP_TIMEZONE;
    const from = localDayStart(day, tz);
    const nextDay = new Date(`${day}T12:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const to = localDayStart(nextDay.toISOString().slice(0, 10), tz);
    const [stops, appointments] = await Promise.all([
      this.loadStops(shopId, day, leg),
      this.prisma.appointment.findMany({
        where: { shopId, withTransport: true, startsAt: { gte: from, lt: to } },
        select: {
          id: true,
          status: true,
          withTransport: true,
          client: { select: { id: true, createdAt: true } },
        },
        orderBy: { startsAt: 'asc' },
      }),
    ]);
    const eligible = appointments.filter(ELIGIBLE);
    const stale = stops.filter((s) => !ELIGIBLE(s.appointment));
    if (stale.length) {
      await this.prisma.transportStop.deleteMany({
        where: { shopId, day, leg, id: { in: stale.map((s) => s.id) } },
      });
    }
    const present = new Set(stops.filter((s) => ELIGIBLE(s.appointment)).map((s) => s.appointmentId));
    const missing = eligible
      .filter((a) => !present.has(a.id))
      .map((a) => ({ appointmentId: a.id, clientCreatedAt: a.client.createdAt }));
    if (missing.length) {
      const history = await this.lastHistory(shopId, day, leg);
      const ordered = orderForRoute(missing, history);
      const nextPosition = stops.reduce((max, s) => Math.max(max, s.position), 0) + 1;
      try {
        await this.prisma.$transaction(
          ordered.map((c, i) =>
            this.prisma.transportStop.create({
              data: { shopId, day, leg, appointmentId: c.appointmentId, position: nextPosition + i },
            }),
          ),
        );
      } catch (error) {
        // Outro acesso gerou as paradas primeiro: recarrega em vez de falhar.
        if (!isUniqueViolation(error)) throw error;
      }
    }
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

  /**
   * A ordem atual é a sugerida quando bate com a que orderForRoute montaria agora
   * (histórico do último dia com rota, senão cadastro do tutor). Arrastar muda a ordem
   * e a etiqueta some; sem paradas, não há ordem para sugerir.
   */
  private async isSuggested(shopId: string, day: string, leg: TransportLeg, stops: StopRow[]): Promise<boolean> {
    if (!stops.length) return false;
    const history = await this.lastHistory(shopId, day, leg);
    const expected = orderForRoute(
      stops.map((s) => ({ appointmentId: s.appointmentId, clientCreatedAt: s.appointment.client.createdAt })),
      history,
    );
    return expected.every((c, i) => c.appointmentId === stops[i]?.appointmentId);
  }

  private toRoute(
    day: string,
    leg: TransportLeg,
    settings: TransportSettings,
    stops: StopRow[],
    suggested: boolean,
    departedAt: Date | null = null,
  ): TransportRoute {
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
      suggested,
      departedAt: departedAt?.toISOString() ?? null,
      settings,
      stops: stops.map((s, i) => ({
        id: s.id,
        appointmentId: s.appointmentId,
        position: s.position,
        status: s.status,
        species: s.appointment.pet.species,
        address: resolveAddress(s.appointment.pet.pickupAddress, s.appointment.client.pickupAddress),
        petName: s.appointment.pet.name,
        clientName: s.appointment.client.name,
        estimatedAt: forecasts[i]?.estimatedAt?.toISOString() ?? null,
        actualAt: s.actualAt?.toISOString() ?? null,
        skipReason: s.skipReason,
        warn: forecasts[i]?.warn ?? false,
        late: forecasts[i]?.late ?? false,
      })),
    };
  }
}

/** Violar a chave única (shop_id, day, leg, appointment_id) de transport_stops. */
const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: string }).code === 'P2002';

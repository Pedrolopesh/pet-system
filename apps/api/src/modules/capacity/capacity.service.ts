import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  BLOCKING_STATUSES,
  type CapacityConflict,
  capacityConflicts,
  type CapacityException,
  type CapacityExceptionEdit,
  type CapacityExceptionInput,
  type CapacitySettings,
  capacitySettingsSchema,
  type DayOccupancy,
  ERROR_CODES,
  slotUsage,
  type TurmaId,
  type Usage,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RulesService } from '../rules/rules.service.js';
import {
  assertCapacity,
  assertCeiling,
  type Booking,
  bookingDays,
  dayOf,
  dbDay,
  limitOn,
  lockBooking,
  periodDays,
  toException,
  type Txs,
} from './capacity.rules.js';
import { turmaConflicts, turmaFor, turmaLimit } from './turma.rules.js';

export const LIMIT_FIELDS = ['daycareCapacity', 'boardingCapacity', 'transportSeats'] as const;
export type LimitField = (typeof LIMIT_FIELDS)[number];

/** Vagas e lugares da loja, como a consulta pede. */
export const SHOP_LIMITS = {
  id: true,
  daycareCapacity: true,
  boardingCapacity: true,
  transportSeats: true,
} satisfies Prisma.ShopSelect;

export type ShopLimits = Prisma.ShopGetPayload<{ select: typeof SHOP_LIMITS }>;

/** Limites da loja, no contrato. */
export const toSettings = (s: ShopLimits): CapacitySettings => ({
  daycareCapacity: s.daycareCapacity,
  boardingCapacity: s.boardingCapacity,
  transportSeats: s.transportSeats,
});

const EXCEPTION_SELECT = {
  id: true,
  day: true,
  daycareCapacity: true,
  boardingCapacity: true,
  transportSeats: true,
  note: true,
} satisfies Prisma.CapacityExceptionSelect;

export type ExceptionRow = Prisma.CapacityExceptionGetPayload<{ select: typeof EXCEPTION_SELECT }>;

/** Atendimento que já ocupou vaga ou lugar (só os que bloqueiam a agenda). */
export const OCCUPYING_SELECT = {
  id: true,
  withTransport: true,
  startsAt: true,
  endsAt: true,
  service: { select: { serviceLine: true, occupiesSlot: true } },
  pet: { select: { birthDate: true, weightKg: true, size: true } },
} satisfies Prisma.AppointmentSelect;

export type OccupyingRow = Prisma.AppointmentGetPayload<{ select: typeof OCCUPYING_SELECT }>;

/**
 * Os dias que um atendimento já gravado ocupa (para a ocupação e para a remarcação).
 * Os dias saem do dia de banco de entrada e saída (meia-noite UTC), como os limites das exceções.
 */
export const occupyingUsage = (
  a: OccupyingRow,
  tz: string,
): ReturnType<typeof slotUsage> =>
  slotUsage({
    occupiesSlot: a.service.occupiesSlot,
    serviceLine: a.service.serviceLine,
    withTransport: a.withTransport,
    startDay: localDay(a.startsAt, tz),
    endDay: localDay(a.endsAt, tz),
  });

/** Exceções do período, por dia (AAAA-MM-DD). */
export const exceptionsByDay = async (
  prisma: Prisma.TransactionClient | PrismaService,
  shopId: string,
  from: string,
  to: string,
): Promise<Map<string, CapacityException>> => {
  const rows = await prisma.capacityException.findMany({
    where: { shopId, day: { gte: dbDay(from), lte: dbDay(to) } },
    select: EXCEPTION_SELECT,
  });
  return new Map(rows.map((e) => [dayOf(e.day), toException(e)]));
}

/**
 * Vagas por dia (creche e hospedagem), lugares de transporte e exceções por data.
 * Só o dono e o gerente editam (a rota exige manageShop); toda a equipe consulta a ocupação.
 */
@Injectable()
export class CapacityService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async limits(shopId: string): Promise<CapacitySettings> {
    return toSettings(await this.shopLimits(shopId));
  }

  /** Limites da loja; 404 se a loja não existe. */
  async shopLimits(shopId: string): Promise<ShopLimits> {
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId }, select: SHOP_LIMITS });
    if (!shop) throw notFound('Loja');
    return shop;
  }

  /** Edita os campos que vieram (vazio = sem limite); os ausentes ficam como estão. */
  async setLimits(
    shopId: string,
    input: z.infer<typeof capacitySettingsSchema>,
  ): Promise<CapacitySettings> {
    const before = await this.shopLimits(shopId);
    const data: Partial<Record<LimitField, number | null>> = {};
    for (const field of LIMIT_FIELDS) {
      if (input[field] !== undefined) data[field] = input[field] ?? null;
    }
    await this.assertAboveBooked(shopId, data);
    // Tirar um limite que existe, ou zerar, muda o dia de todo mundo: pede confirmação.
    const risky = LIMIT_FIELDS.filter(
      (f) => f in data && (data[f] === null ? before[f] !== null : data[f] === 0 && before[f] !== 0),
    );
    if (risky.length && !input.confirm)
      throw new AppError(
        409,
        ERROR_CODES.CONFIRM_REQUIRED,
        'Isto tira o limite ou deixa 0 vaga: todos os dias passam a ficar sem controle ou lotados. Confirme para salvar, ou digite o número de vagas.',
        { fields: risky },
      );
    if (!Object.keys(data).length) return this.limits(shopId);
    const updated = await this.prisma.shop.update({
      where: { id: shopId },
      data,
      select: SHOP_LIMITS,
    });
    return toSettings(updated);
  }

  /**
   * PET-245: o limite não pode ficar abaixo das reservas já feitas (agendado, confirmado, em
   * atendimento ou pronto). Igual ao ocupado é aceito. Com `day`, vale para o dia da exceção; sem
   * ele, para os próximos dias que seguem o limite da loja (os de exceção têm limite próprio).
   */
  private async assertAboveBooked(
    shopId: string,
    data: Partial<Record<LimitField, number | null>>,
    day?: string,
  ): Promise<void> {
    const fields = LIMIT_FIELDS.filter((f) => data[f] !== undefined && data[f] !== null);
    if (!fields.length) return;
    const today = localDay(this.clock.now(), this.env.SHOP_TIMEZONE);
    const start = day && day > today ? day : today;
    if (day && day < today) return;
    const rows = await this.occupancy(shopId, start, day ? 1 : 120);
    const kind = {
      daycareCapacity: 'daycare',
      boardingCapacity: 'boarding',
      transportSeats: 'transport',
    } as const;
    const label = {
      daycareCapacity: 'vagas de creche',
      boardingCapacity: 'vagas de hotel',
      transportSeats: 'lugares na van',
    } as const;
    for (const f of fields) {
      const limit = data[f] as number;
      for (const r of rows) {
        if (!day && r.exception && r.exception[f] !== null) continue;
        const used = r[kind[f]].used;
        if (used > limit)
          throw new AppError(
            409,
            ERROR_CODES.VALIDATION_ERROR,
            `Já há ${used} reservas em ${r.day.slice(8, 10)}/${r.day.slice(5, 7)}, então o limite de ${label[f]} não pode ficar abaixo de ${used}. Digite ${used} ou mais, ou libere vagas antes.`,
          );
      }
    }
  }

  async listExceptions(shopId: string): Promise<CapacityException[]> {
    const rows = await this.prisma.capacityException.findMany({
      where: { shopId },
      select: EXCEPTION_SELECT,
      orderBy: { day: 'asc' },
    });
    return rows.map(toException);
  }

  async createException(shopId: string, input: CapacityExceptionInput): Promise<CapacityException> {
    const exists = await this.prisma.capacityException.findFirst({
      where: { shopId, day: dbDay(input.day) },
      select: { id: true },
    });
    if (exists) throw exceptionExists();
    await this.assertAboveBooked(
      shopId,
      {
        daycareCapacity: input.daycareCapacity ?? null,
        boardingCapacity: input.boardingCapacity ?? null,
        transportSeats: input.transportSeats ?? null,
      },
      input.day,
    );
    try {
      const row = await this.prisma.capacityException.create({
        data: {
          shopId,
          day: dbDay(input.day),
          daycareCapacity: input.daycareCapacity ?? null,
          boardingCapacity: input.boardingCapacity ?? null,
          transportSeats: input.transportSeats ?? null,
          note: input.note ?? '',
        },
        select: EXCEPTION_SELECT,
      });
      return toException(row);
    } catch (error) {
      // Duas criações para o mesmo dia ao mesmo tempo: a segunda esbarra na chave única.
      if (isUniqueViolation(error)) throw exceptionExists();
      throw error;
    }
  }

  async updateException(
    shopId: string,
    id: string,
    input: CapacityExceptionEdit,
  ): Promise<CapacityException> {
    const current = await this.prisma.capacityException.findFirst({
      where: { id, shopId },
      select: { id: true },
    });
    if (!current) throw notFound('Exceção');
    const data: Partial<Record<LimitField, number | null>> & { note?: string } = {};
    for (const field of LIMIT_FIELDS) {
      if (input[field] !== undefined) data[field] = input[field] ?? null;
    }
    if (input.note !== undefined) data.note = input.note;
    const currentRow = await this.prisma.capacityException.findUnique({
      where: { id },
      select: { day: true },
    });
    await this.assertAboveBooked(shopId, data, dayOf(currentRow!.day));
    const row = await this.prisma.capacityException.update({
      where: { id },
      data,
      select: EXCEPTION_SELECT,
    });
    return toException(row);
  }

  async deleteException(shopId: string, id: string): Promise<void> {
    const { count } = await this.prisma.capacityException.deleteMany({ where: { id, shopId } });
    if (count !== 1) throw notFound('Exceção');
  }

  /**
   * Ocupação por dia no período: vagas de creche, de hospedagem e lugares de transporte usados
   * contra o limite efetivo do dia (número fixo da loja ou exceção).
   */
  async occupancy(shopId: string, from: string, days: number): Promise<DayOccupancy[]> {
    const list = periodDays(from, days);
    const first = dbDay(addDays(list[0]!, -1));
    const last = dbDay(addDays(list[list.length - 1]!, 2));
    const [shop, exceptions, appointments] = await Promise.all([
      this.prisma.shop.findUnique({ where: { id: shopId }, select: SHOP_LIMITS }),
      exceptionsByDay(this.prisma, shopId, list[0]!, list[list.length - 1]!),
      this.prisma.appointment.findMany({
        where: {
          shopId,
          status: { in: BLOCKING_STATUSES },
          // Atendimentos que tocam o período: entrada antes do fim e saída depois do começo.
          startsAt: { lt: last },
          endsAt: { gte: first },
        },
        select: OCCUPYING_SELECT,
      }),
    ]);
    const fixed = shop ? toSettings(shop) : null;
    const tz = this.env.SHOP_TIMEZONE;
    const usage = appointments.map((a) => occupyingUsage(a, tz));
    return list.map((day) => {
      const exception = exceptions.get(day) ?? null;
      const limits = limitOn(fixed, exception);
      const count = (kind: 'daycare' | 'boarding' | 'transport') =>
        usage.filter((u) => u[kind].includes(day)).length;
      const used = (
        kind: 'daycare' | 'boarding' | 'transport',
        limit: number | null,
      ): Usage => ({ used: count(kind), limit });
      return {
        day,
        daycare: used('daycare', limits.daycareCapacity),
        boarding: used('boarding', limits.boardingCapacity),
        transport: used('transport', limits.transportSeats),
        exception,
      };
    });
  }

  /**
   * Na transação da reserva (balcão e portal): trava por loja e dia, confere vagas de creche e de
   * hospedagem e lugares de transporte e devolve o que estourou (vazio = cabe) ou lança 409.
   * `allow` é quem pode encaixar (dono e gerente); `confirmed` é a confirmação do aviso.
   */
  async reserve(
    tx: Txs,
    shopId: string,
    booking: Booking,
    opts: { allow: boolean; confirmed: boolean; ignoreId?: string; ceilingPercent?: number },
  ): Promise<CapacityConflict[]> {
    const tz = this.env.SHOP_TIMEZONE;
    const days = bookingDays(booking, tz);
    await lockBooking(tx, shopId, days, tz, opts.ignoreId);
    const limits = await this.limitsIn(tx, shopId);
    const exceptions = await exceptionsByDay(tx, shopId, days.startDay, days.endDay);
    const occupying = await this.occupyingRows(tx, shopId, days.startDay, days.endDay, opts.ignoreId);
    const used = (kind: 'daycare' | 'boarding' | 'transport', day: string): number =>
      occupying.filter((a) => occupyingUsage(a, tz)[kind].includes(day)).length;
    const conflicts = capacityConflicts(
      days,
      used,
      (day) => limitOn(limits, exceptions.get(day) ?? null),
    );
    conflicts.push(...(await this.turmaConflicts(tx, shopId, booking, days.daycare, occupying)));
    // Depois da trava do dia: dois encaixes ao mesmo tempo não passam juntos do teto.
    if (opts.ceilingPercent !== undefined) assertCeiling(conflicts, opts.ceilingPercent);
    return assertCapacity(conflicts, opts.allow, opts.confirmed);
  }

  /**
   * Dentro de uma transação (a mesma da reserva): atendimentos que já ocupam vaga ou lugar entre
   * `start` e `end` (inclusive), sem o que está sendo remarcado (`ignoreId`).
   */
  async occupyingRows(
    tx: Txs,
    shopId: string,
    start: string,
    end: string,
    ignoreId?: string,
  ): Promise<OccupyingRow[]> {
    return tx.appointment.findMany({
      where: {
        shopId,
        status: { in: BLOCKING_STATUSES },
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
        // Folga de um dia de cada lado: o dia local da loja difere do dia UTC. O dia exato de cada
        // atendimento é conferido depois, no fuso da loja.
        startsAt: { lt: dbDay(addDays(end, 2)) },
        endsAt: { gte: dbDay(addDays(start, -1)) },
      },
      select: OCCUPYING_SELECT,
    });
  }

  /**
   * Lotação da turma do pet (PET-120), na mesma transação e depois da trava do dia. Só vale para
   * creche com pet conhecido e turma com número; turma sem número e pet sem turma não bloqueiam.
   */
  private async turmaConflicts(
    tx: Txs,
    shopId: string,
    booking: Booking,
    daycareDays: string[],
    occupying: OccupyingRow[],
  ): Promise<CapacityConflict[]> {
    if (!booking.petId || !daycareDays.length) return [];
    const pet = await tx.pet.findFirst({
      where: { id: booking.petId, client: { shopId } },
      select: { birthDate: true, weightKg: true, size: true },
    });
    if (!pet) return [];
    const tz = this.env.SHOP_TIMEZONE;
    const rules = await this.rules.forCheck(shopId);
    const today = localDay(this.clock.now(), tz);
    const turma = turmaFor(pet, today, rules);
    if (!turma) return [];
    return turmaConflicts(turma, turmaLimit(rules, turma), daycareDays, (day) =>
      occupying.filter(
        (a) => occupyingUsage(a, tz).daycare.includes(day) && turmaFor(a.pet, today, rules) === turma,
      ).length,
    );
  }

  /**
   * Fora da transação (telas de Pedidos e de Vagas): a turma do pet e a pior ocupação dela nos
   * dias de creche pedidos. Null quando o pet não tem turma ou a turma não tem número (não limita).
   */
  async turmaLoad(
    shopId: string,
    petId: string,
    days: string[],
    ignoreId?: string,
  ): Promise<{ turma: TurmaId; limit: number; used: number } | null> {
    if (!days.length) return null;
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { birthDate: true, weightKg: true, size: true },
    });
    if (!pet) return null;
    const tz = this.env.SHOP_TIMEZONE;
    const rules = await this.rules.forCheck(shopId);
    const today = localDay(this.clock.now(), tz);
    const turma = turmaFor(pet, today, rules);
    const limit = turma ? turmaLimit(rules, turma) : null;
    if (!turma || limit === null) return null;
    const sorted = [...days].sort();
    const occupying = await this.occupyingRows(
      this.prisma,
      shopId,
      sorted[0]!,
      sorted[sorted.length - 1]!,
      ignoreId,
    );
    const usages = occupying
      .filter((a) => turmaFor(a.pet, today, rules) === turma)
      .map((a) => occupyingUsage(a, tz));
    const used = Math.max(...days.map((d) => usages.filter((u) => u.daycare.includes(d)).length));
    return { turma, limit, used };
  }

  /** Limites da loja dentro da transação da reserva. */
  private async limitsIn(tx: Txs, shopId: string): Promise<CapacitySettings> {
    const shop = await tx.shop.findUnique({ where: { id: shopId }, select: SHOP_LIMITS });
    if (!shop) throw notFound('Loja');
    return toSettings(shop);
  }
}

const exceptionExists = (): AppError =>
  new AppError(409, ERROR_CODES.EXCEPTION_EXISTS, 'Esse dia já tem exceção. Edite a que existe.');

/** Violar a chave única (shop_id, day) de capacity_exceptions. */
const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: string }).code === 'P2002';
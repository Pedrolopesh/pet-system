import { Inject, Injectable } from '@nestjs/common';
import {
  BLOCKING_STATUSES,
  type CalendarItem,
  type CapacityConflict,
  type CloseDayResult,
  type closeDaySchema,
  type DaySituation,
  ERROR_CODES,
  needsSingle,
  overbookVerdict,
  type ReleaseResult,
  type releaseSchema,
  type ReopenDayResult,
  type ReservePet,
  type ReserveResult,
  type reserveSchema,
  TURMA_LABEL,
  type VagaRow,
  type VagasDay,
  type VagasDayDetail,
  type VagasWeek,
  type WaitEntry,
  type waitSchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { Mailer } from '../../common/mailer.js';
import { notFound } from '../../common/not-found.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type Actor, AgendaService } from '../agenda/agenda.service.js';
import { CalendarService } from '../calendar/calendar.service.js';
import { CapacityService } from '../capacity/capacity.service.js';
import { PackageBalanceService, weeklyLimitError } from '../packages/package-balance.service.js';
import { RulesService } from '../rules/rules.service.js';
import { atLocalTime } from './creche.rules.js';
import { CrecheDayService } from './creche-day.service.js';

type ReserveBody = z.output<typeof reserveSchema>;
type ReleaseBody = z.output<typeof releaseSchema>;
type CloseDayBody = z.output<typeof closeDaySchema>;
type WaitBody = z.output<typeof waitSchema>;

const DAY_MS = 86_400_000;
/** Quantas semanas à frente a reserva fixa já aparece reservada. */
const FIXED_WEEKS = 8;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const WEEKDAYS_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const addDays = (day: string, n: number): string =>
  new Date(new Date(`${day}T12:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (day: string): number => new Date(`${day}T12:00:00Z`).getUTCDay();
const covers = (item: CalendarItem, day: string): boolean =>
  item.startDay <= day && day <= (item.endDay ?? item.startDay);
const bad = (message: string, status = 400): AppError =>
  new AppError(
    status,
    status === 409 ? ERROR_CODES.CAPACITY_FULL : ERROR_CODES.VALIDATION_ERROR,
    message,
  );

const ACTIVE_WAIT = ['esperando', 'avisada'] as const;

/** Sem confirmação de encaixe (e nas reservas fixas geradas sozinhas). */
const NO_ACTOR: Actor = { id: '', allow: false };

@Injectable()
export class CrecheVagasService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(CalendarService) private readonly calendar: CalendarService,
    @Inject(AgendaService) private readonly agenda: AgendaService,
    @Inject(CrecheDayService) private readonly day: CrecheDayService,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  private get tz(): string {
    return this.env.SHOP_TIMEZONE;
  }

  private today(): string {
    return localDay(this.clock.now(), this.tz);
  }

  private startsAt(day: string, time: string): Date {
    return atLocalTime(startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz), time);
  }

  /** Diária de creche da loja: o serviço que ocupa vaga na linha creche. */
  private async daycareService(shopId: string) {
    const found = await this.prisma.product.findFirst({
      where: {
        shopId,
        category: 'servico',
        active: true,
        serviceLine: 'creche',
        occupiesSlot: true,
        billingType: 'diaria',
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!found) throw bad('Cadastre a diária de creche em Serviços e preços antes de reservar.');
    return found;
  }

  private situation(
    used: number,
    limit: number | null,
    closed: boolean,
    boarding: number | null,
  ): DaySituation {
    if (closed) return (boarding ?? 0) > 0 ? 'so_hotel' : 'fechada';
    return limit !== null && used >= limit ? 'lotada' : 'aberta';
  }

  /**
   * Quem encaixa por esta tela: papel e regra da creche precisam deixar, e o teto vai junto para
   * ser conferido na transação. Sem permissão ou com a opção desligada, ninguém.
   */
  private async overbooker(shopId: string, actor: Actor): Promise<Actor> {
    if (!actor.allow) return NO_ACTOR;
    const rules = await this.rules.get(shopId);
    return rules.overbookOnVagas ? { ...actor, ceilingPercent: rules.overbookPercent } : NO_ACTOR;
  }

  /** Semana (7 dias) a partir de `from`; sem `from`, a semana de hoje começando na segunda. */
  async week(shopId: string, from?: string, actor: Actor = NO_ACTOR): Promise<VagasWeek> {
    const today = this.today();
    await this.rollForward(shopId);
    const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
    const start = from ?? monday;
    const [occupancy, items, waits] = await Promise.all([
      this.capacity.occupancy(shopId, start, 7),
      this.calendar.list(shopId),
      this.prisma.waitlistEntry.groupBy({
        by: ['day'],
        where: {
          shopId,
          status: { in: [...ACTIVE_WAIT] },
          day: { gte: start, lte: addDays(start, 6) },
        },
        _count: { _all: true },
      }),
    ]);
    const waiting = new Map(waits.map((w) => [w.day, w._count._all]));
    const { ceilingPercent } = await this.overbooker(shopId, actor);
    const days: VagasDay[] = occupancy.map((o) => {
      const closedItem = items.find((i) => i.kind === 'sem_creche' && covers(i, o.day));
      return {
        day: o.day,
        situation: this.situation(o.daycare.used, o.daycare.limit, !!closedItem, o.boarding.limit),
        used: o.daycare.used,
        limit: o.daycare.limit,
        waiting: waiting.get(o.day) ?? 0,
        isToday: o.day === today,
        note: closedItem?.description ?? '',
        canOverbook:
          ceilingPercent !== undefined &&
          o.daycare.limit !== null &&
          overbookVerdict(o.daycare.used + 1, o.daycare.limit, ceilingPercent) !== 'barrado',
      };
    });
    return { from: start, today, limit: occupancy[0]?.daycare.limit ?? null, days };
  }

  /** Reservas do dia (creche) e a lista de espera. */
  async detail(shopId: string, day: string): Promise<VagasDayDetail> {
    const week = await this.week(shopId, day);
    const info = week.days[0]!;
    const from = startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz);
    const rows = await this.prisma.appointment.findMany({
      where: {
        shopId,
        startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
        // Os mesmos status que a conta de vagas usa: contador e lista contam os mesmos pets.
        status: { in: BLOCKING_STATUSES },
        service: { occupiesSlot: true, serviceLine: 'creche' },
      },
      select: {
        id: true,
        petId: true,
        arrivedAt: true,
        planCoverage: true,
        fixedReservation: { select: { weekdays: true } },
        pet: { select: { name: true, breed: true, client: { select: { name: true } } } },
      },
      orderBy: { startsAt: 'asc' },
    });
    const vac = await this.day.vaccines(
      shopId,
      [...new Set(rows.map((r) => r.petId))],
      this.today(),
    );
    const list: VagaRow[] = await Promise.all(
      rows.map(async (r) => {
        const days = r.fixedReservation?.weekdays ?? [];
        return {
          appointmentId: r.id,
          petId: r.petId,
          petName: r.pet.name,
          breed: r.pet.breed,
          tutorName: r.pet.client.name,
          packageLabel: await this.day.packageLabel(shopId, r.petId, r.planCoverage),
          vaccine: vac.get(r.petId)!,
          kind: days.length
            ? `Reserva fixa: ${[...days]
                .sort()
                .map((d) => WEEKDAYS[d])
                .join(', ')}`
            : `Só nesta ${WEEKDAYS_LONG[weekdayOf(day)]}`,
          fixed: days.length > 0,
          arrived: !!r.arrivedAt,
        };
      }),
    );
    return {
      day,
      situation: info.situation,
      used: info.used,
      limit: info.limit,
      total: list.length,
      rows: list,
      waiting: await this.waitList(shopId, day),
    };
  }

  async waitList(shopId: string, day: string): Promise<WaitEntry[]> {
    const rows = await this.prisma.waitlistEntry.findMany({
      where: { shopId, day, status: { in: [...ACTIVE_WAIT] } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        petId: true,
        status: true,
        createdAt: true,
        pet: { select: { name: true, breed: true, client: { select: { name: true } } } },
      },
    });
    const firstOpen = rows.find((r) => r.status === 'esperando')?.id;
    return rows.map((r, i) => ({
      id: r.id,
      position: i + 1,
      petId: r.petId,
      petName: r.pet.name,
      breed: r.pet.breed,
      tutorName: r.pet.client.name,
      requestedAt: r.createdAt.toISOString(),
      notified: r.status === 'avisada',
      next: r.id === firstOpen,
    }));
  }

  async petInfo(
    shopId: string,
    petId: string,
    day?: string,
    ignoreId?: string,
    actor: Actor = NO_ACTOR,
  ): Promise<ReservePet> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { id: true, name: true, breed: true, client: { select: { name: true } } },
    });
    if (!pet) throw notFound('Pet');
    const load = day ? await this.capacity.turmaLoad(shopId, pet.id, [day], ignoreId) : null;
    const { ceilingPercent } = await this.overbooker(shopId, actor);
    return {
      turmaFull:
        load && load.used >= load.limit
          ? {
              turma: load.turma,
              used: load.used,
              limit: load.limit,
              canOverbook:
                ceilingPercent !== undefined &&
                overbookVerdict(load.used + 1, load.limit, ceilingPercent) !== 'barrado',
            }
          : null,
      petId: pet.id,
      petName: pet.name,
      breed: pet.breed,
      tutorName: pet.client.name,
      packageLabel: await this.day.packageLabel(shopId, pet.id),
      plan: day
        ? await this.packages.dayPlan(
            this.prisma,
            shopId,
            pet.id,
            this.startsAt(day, '08:00'),
            ignoreId,
          )
        : null,
    };
  }

  /* ---------- reservar ---------- */

  private async petOrFail(shopId: string, petId: string) {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { id: true, clientId: true, name: true },
    });
    if (!pet) throw notFound('Pet');
    return pet;
  }

  /** Reserva um dia; devolve o motivo em texto quando não deu (dia fechado, lotado, já reservado). */
  private async reserveOne(
    shopId: string,
    pet: { id: string; clientId: string },
    serviceId: string,
    serviceMinutes: number | null,
    day: string,
    time: string,
    fixedId: string | null,
    closed: (day: string) => boolean,
    askSingle = false,
    overbook: Actor = NO_ACTOR,
  ): Promise<string | null> {
    if (closed(day)) return 'A creche não abre nesse dia.';
    const from = startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz);
    const dup = await this.prisma.appointment.findFirst({
      where: {
        shopId,
        petId: pet.id,
        startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
        status: { notIn: ['cancelado', 'faltou'] },
        service: { occupiesSlot: true, serviceLine: 'creche' },
      },
      select: { id: true },
    });
    if (dup) return 'O pet já tem reserva nesse dia.';
    try {
      const created = await this.agenda.create(
        shopId,
        {
          clientId: pet.clientId,
          petId: pet.id,
          serviceId,
          employeeId: null,
          startsAt: this.startsAt(day, time).toISOString(),
          durationMinutes: serviceMinutes ?? 600,
          notes: '',
          withTransport: false,
          // Só chega um ator que encaixa quando a pessoa confirmou o aviso.
          confirmOverCapacity: overbook.allow,
        },
        { ...overbook, askSingle },
      );
      if (fixedId)
        await this.prisma.appointment.update({
          where: { id: created.id },
          data: { fixedReservationId: fixedId },
        });
      return null;
    } catch (e) {
      if (e instanceof AppError && e.code === ERROR_CODES.WEEKLY_LIMIT) throw e;
      if (e instanceof AppError && e.details?.ceilingReached) throw e;
      if (e instanceof AppError && e.getStatus() === 409) {
        // Turma cheia com o dia ainda aberto: diz qual turma, em vez de "dia lotado".
        const conflicts = (e.details?.conflicts ?? []) as CapacityConflict[];
        const t = conflicts.find((c) => c.turma);
        return t && conflicts.every((c) => c.turma)
          ? `A turma ${TURMA_LABEL[t.turma!]} está lotada nesse dia (${t.used}/${t.limit}).`
          : 'O dia está lotado.';
      }
      throw e;
    }
  }

  private async closedFn(shopId: string): Promise<(day: string) => boolean> {
    const items = await this.calendar.list(shopId);
    return (day) => items.some((i) => i.kind === 'sem_creche' && covers(i, day));
  }

  async reserve(shopId: string, body: ReserveBody, actor: Actor): Promise<ReserveResult> {
    const today = this.today();
    if (body.day < today) throw bad('Escolha um dia de hoje em diante.');
    const pet = await this.petOrFail(shopId, body.petId);
    if (body.waitlist) {
      await this.addWait(shopId, { petId: body.petId, day: body.day, time: body.time });
      return { reserved: [], skipped: [], waitlisted: true };
    }
    let overbook = NO_ACTOR;
    if (body.confirmOverCapacity) {
      if (!actor.allow)
        throw new AppError(
          403,
          ERROR_CODES.FORBIDDEN,
          'Só o dono e o gerente podem encaixar acima do limite.',
        );
      overbook = await this.overbooker(shopId, actor);
      if (!overbook.allow)
        throw bad('O encaixe pela Agenda de vagas está desligado nas Regras da creche.', 409);
    }
    const service = await this.daycareService(shopId);
    const closed = await this.closedFn(shopId);

    if (body.repeat === 'dia') {
      const why = await this.reserveOne(
        shopId,
        pet,
        service.id,
        service.durationMinutes,
        body.day,
        body.time,
        null,
        closed,
        !body.single,
        overbook,
      );
      if (why) throw bad(why, why.includes('lotad') ? 409 : 400);
      await this.markWaitReserved(shopId, pet.id, body.day);
      return { reserved: [body.day], skipped: [], waitlisted: false };
    }

    const plan = await this.packages.dayPlan(
      this.prisma,
      shopId,
      pet.id,
      this.startsAt(body.day, body.time),
    );
    if (plan && needsSingle(plan) && !body.single) throw weeklyLimitError();
    // O encaixe vale só para o dia confirmado e vem antes da reserva fixa: se o teto barrar, nada
    // fica gravado. As outras semanas seguem o limite.
    if (overbook.allow) {
      const why = await this.reserveOne(
        shopId,
        pet,
        service.id,
        service.durationMinutes,
        body.day,
        body.time,
        null,
        closed,
        false,
        overbook,
      );
      if (why) throw bad(why);
    }
    const fixed = await this.prisma.fixedReservation.create({
      data: {
        shopId,
        clientId: pet.clientId,
        petId: pet.id,
        serviceId: service.id,
        weekdays: [weekdayOf(body.day)],
        arrivalTime: body.time,
        startsOn: body.day,
      },
    });
    if (overbook.allow) {
      const from = startOfLocalDay(new Date(`${body.day}T12:00:00Z`), this.tz);
      await this.prisma.appointment.updateMany({
        where: {
          shopId,
          petId: pet.id,
          startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
          status: { notIn: ['cancelado', 'faltou'] },
          service: { occupiesSlot: true, serviceLine: 'creche' },
        },
        data: { fixedReservationId: fixed.id },
      });
    }
    const result = await this.materialize(shopId, fixed.id, today, closed);
    if (overbook.allow) result.reserved.unshift(body.day);
    if (!result.reserved.length)
      throw bad(result.skipped[0]?.reason ?? 'Não foi possível reservar.', 409);
    await this.markWaitReserved(shopId, pet.id, body.day);
    return { ...result, waitlisted: false };
  }

  /** Gera as reservas das próximas semanas de uma reserva fixa (idempotente). */
  private async materialize(
    shopId: string,
    fixedId: string,
    today: string,
    closed: (day: string) => boolean,
  ): Promise<{ reserved: string[]; skipped: { day: string; reason: string }[] }> {
    const fixed = await this.prisma.fixedReservation.findFirst({
      where: { id: fixedId, shopId, active: true },
      include: { service: { select: { durationMinutes: true } } },
    });
    const out = { reserved: [] as string[], skipped: [] as { day: string; reason: string }[] };
    if (!fixed) return out;
    const startDay = fixed.startsOn > today ? fixed.startsOn : today;
    const existing = await this.prisma.appointment.findMany({
      where: { fixedReservationId: fixed.id },
      select: { startsAt: true },
    });
    const have = new Set(existing.map((a) => localDay(a.startsAt, this.tz)));
    for (let i = 0; i <= FIXED_WEEKS * 7; i++) {
      const day = addDays(startDay, i);
      if (!fixed.weekdays.includes(weekdayOf(day)) || have.has(day)) continue;
      const why = await this.reserveOne(
        shopId,
        { id: fixed.petId, clientId: fixed.clientId },
        fixed.serviceId,
        fixed.service.durationMinutes,
        day,
        fixed.arrivalTime,
        fixed.id,
        closed,
      );
      if (why) out.skipped.push({ day, reason: why });
      else out.reserved.push(day);
    }
    return out;
  }

  /** Mantém as reservas fixas reservadas até FIXED_WEEKS semanas à frente. */
  private async rollForward(shopId: string): Promise<void> {
    const fixed = await this.prisma.fixedReservation.findMany({
      where: { shopId, active: true },
      select: { id: true },
    });
    if (!fixed.length) return;
    const closed = await this.closedFn(shopId);
    const today = this.today();
    for (const f of fixed) await this.materialize(shopId, f.id, today, closed);
  }

  /* ---------- fechar e reabrir o dia (PET-245) ---------- */

  /** Reservas de creche já feitas no dia, com quem avisar. */
  private async dayReservations(shopId: string, day: string) {
    const from = startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz);
    return this.prisma.appointment.findMany({
      where: {
        shopId,
        startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
        status: { in: BLOCKING_STATUSES },
        service: { occupiesSlot: true, serviceLine: 'creche' },
      },
      select: {
        id: true,
        arrivedAt: true,
        pet: { select: { name: true, client: { select: { name: true, email: true, phone: true } } } },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  async closeDay(shopId: string, body: CloseDayBody, userId: string | null): Promise<CloseDayResult> {
    if (body.day < this.today()) throw bad('Escolha um dia de hoje em diante.');
    if ((await this.closedFn(shopId))(body.day)) throw bad('Esse dia já está fechado.', 409);
    const rows = await this.dayReservations(shopId, body.day);
    const n = rows.length;
    if (n > 0 && !body.action)
      throw new AppError(
        409,
        ERROR_CODES.CONFIRM_REQUIRED,
        `Esse dia tem ${n} ${n === 1 ? 'reserva' : 'reservas'}. Escolha avisar os tutores ou liberar as vagas.`,
        { reservations: n },
      );
    if (n > 0 && body.action === 'liberar' && !body.confirm)
      throw new AppError(
        409,
        ERROR_CODES.CONFIRM_REQUIRED,
        `Liberar cancela as ${n} reservas do dia. Confirme para cancelar.`,
        { reservations: n },
      );
    await this.calendar.create(shopId, {
      kind: 'sem_creche',
      startDay: body.day,
      endDay: null,
      title: null,
      description: null,
    });
    const result: CloseDayResult = {
      day: body.day,
      reservations: n,
      action: n > 0 ? (body.action ?? null) : null,
      released: 0,
      emailed: [],
      whatsapp: [],
    };
    if (!n) return result;
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId }, select: { name: true } });
    const date = `${body.day.slice(8, 10)}/${body.day.slice(5, 7)}`;
    if (body.action === 'liberar') {
      for (const r of rows) {
        // Pet que já deu entrada não é cancelado: a saída é registrada em Hoje.
        if (r.arrivedAt) continue;
        await this.agenda.setStatus(shopId, r.id, 'cancelado');
        await this.prisma.appointment.update({
          where: { id: r.id },
          data: {
            releasedReason: 'Dia fechado',
            releasedBy: userId || null,
            releasedAt: this.clock.now(),
            releaseNotify: false,
          },
        });
        result.released += 1;
      }
      return result;
    }
    for (const r of rows) {
      const c = r.pet.client;
      const item = { petName: r.pet.name, tutorName: c.name };
      const text =
        `Olá, ${c.name}! A ${shop?.name ?? 'creche'} não abre em ${date}. ` +
        `A reserva de ${r.pet.name} para esse dia continua anotada; fale com a creche para combinar outro dia.`;
      if (c.email) {
        // A falha do envio não desfaz o fechamento do dia.
        this.mailer.sendInBackground({
          to: c.email,
          subject: `${shop?.name ?? 'Creche'}: sem creche em ${date}`,
          text,
        });
        result.emailed.push(item);
      } else {
        const digits = c.phone.replace(/\D/g, '');
        result.whatsapp.push({
          ...item,
          link: digits.length >= 10 ? `https://wa.me/55${digits}?text=${encodeURIComponent(text)}` : null,
        });
      }
    }
    return result;
  }

  /** Só tira o fechamento; reserva cancelada não volta. */
  async reopenDay(shopId: string, day: string): Promise<ReopenDayResult> {
    const changed = await this.calendar.reopenDay(shopId, day);
    if (!changed) throw bad('Esse dia não está fechado.', 409);
    return { day };
  }

  /* ---------- liberar ---------- */

  async release(
    shopId: string,
    body: ReleaseBody,
    userId: string | null = null,
  ): Promise<ReleaseResult> {
    const appt = await this.prisma.appointment.findFirst({
      where: { id: body.appointmentId, shopId, service: { occupiesSlot: true } },
      select: { id: true, status: true, arrivedAt: true, startsAt: true },
    });
    if (!appt) throw notFound('Reserva');
    if (appt.arrivedAt) throw bad('O pet já deu entrada. Registre a saída em Hoje.', 409);
    await this.agenda.setStatus(shopId, appt.id, 'cancelado');
    await this.prisma.appointment.update({
      where: { id: appt.id },
      data: {
        releasedReason: body.reason || null,
        // 04d: quem liberou e quando; o aviso ao tutor é só a opção marcada, sem envio real (PET-40).
        releasedBy: userId || null,
        releasedAt: this.clock.now(),
        releaseNotify: body.notify,
      },
    });
    const notified = await this.promoteFromQueue(
      shopId,
      localDay(appt.startsAt, this.tz),
      body.notify,
      userId,
    );
    return { appointmentId: appt.id, notified };
  }

  /** Diária de creche ativa do pet no dia (banho e outros serviços com profissional não contam). */
  private async activeDaycare(shopId: string, petId: string, day: string): Promise<boolean> {
    const from = startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz);
    const found = await this.prisma.appointment.findFirst({
      where: {
        shopId,
        petId,
        startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
        status: { in: BLOCKING_STATUSES },
        service: { occupiesSlot: true, serviceLine: 'creche', performerRole: null },
      },
      select: { id: true },
    });
    return !!found;
  }

  /**
   * Depois da liberação: com vaga livre, percorre a fila em ordem. Quem já tem diária no dia sai da
   * fila sem reserva nova; o primeiro sem diária ganha a reserva (serviço da diária, horário da
   * entrada) e sai da fila. Sem vaga livre, a fila não muda.
   */
  private async promoteFromQueue(
    shopId: string,
    day: string,
    notify: boolean,
    userId: string | null,
  ): Promise<ReleaseResult['notified']> {
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { shopId, day, status: { in: [...ACTIVE_WAIT] } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        petId: true,
        clientId: true,
        arrivalTime: true,
        pet: { select: { name: true, client: { select: { name: true } } } },
      },
    });
    if (!entries.length) return null;
    const occ = (await this.capacity.occupancy(shopId, day, 1))[0]?.daycare;
    if (occ && occ.limit !== null && occ.used >= occ.limit) return null;
    const service = await this.daycareService(shopId);
    const closed = await this.closedFn(shopId);
    for (const entry of entries) {
      // Pega a entrada antes de agir: duas liberações ao mesmo tempo não promovem o mesmo pet.
      const claimed = await this.prisma.waitlistEntry.updateMany({
        where: { id: entry.id, status: { in: [...ACTIVE_WAIT] } },
        data: { status: 'removida' },
      });
      if (!claimed.count) continue;
      if (await this.activeDaycare(shopId, entry.petId, day)) continue;
      let why: string | null;
      try {
        why = await this.reserveOne(
          shopId,
          { id: entry.petId, clientId: entry.clientId },
          service.id,
          service.durationMinutes,
          day,
          entry.arrivalTime,
          null,
          closed,
        );
      } catch (e) {
        await this.restoreEntry(entry.id);
        if (e instanceof AppError) continue;
        throw e;
      }
      if (why) {
        // Dia fechado ou lotado de repente: a fila fica como estava.
        await this.restoreEntry(entry.id);
        return null;
      }
      await this.prisma.waitlistEntry.update({
        where: { id: entry.id },
        data: { status: 'reservada', notifiedAt: notify ? this.clock.now() : null },
      });
      const from = startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz);
      await this.prisma.appointment.updateMany({
        where: {
          shopId,
          petId: entry.petId,
          startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
          status: { in: BLOCKING_STATUSES },
          service: { occupiesSlot: true, serviceLine: 'creche' },
        },
        data: { releasedBy: userId || null, releasedAt: this.clock.now(), releaseNotify: notify },
      });
      return notify ? { petName: entry.pet.name, tutorName: entry.pet.client.name } : null;
    }
    return null;
  }

  private async restoreEntry(id: string): Promise<void> {
    await this.prisma.waitlistEntry.update({ where: { id }, data: { status: 'esperando' } });
  }

  /* ---------- lista de espera ---------- */

  async addWait(shopId: string, body: WaitBody): Promise<WaitEntry[]> {
    const pet = await this.petOrFail(shopId, body.petId);
    if (body.day < this.today()) throw bad('Escolha um dia de hoje em diante.');
    if (await this.activeDaycare(shopId, pet.id, body.day))
      throw bad(
        `${pet.name} já tem diária nesse dia. Não precisa entrar na espera; veja a reserva em Agenda de vagas.`,
      );
    const dup = await this.prisma.waitlistEntry.findFirst({
      where: { shopId, petId: pet.id, day: body.day, status: { in: [...ACTIVE_WAIT] } },
      select: { id: true },
    });
    if (!dup)
      await this.prisma.waitlistEntry.create({
        data: {
          shopId,
          clientId: pet.clientId,
          petId: pet.id,
          day: body.day,
          arrivalTime: body.time,
        },
      });
    return this.waitList(shopId, body.day);
  }

  async removeWait(shopId: string, id: string): Promise<WaitEntry[]> {
    const entry = await this.prisma.waitlistEntry.findFirst({
      where: { id, shopId, status: { in: [...ACTIVE_WAIT] } },
      select: { id: true, day: true },
    });
    if (!entry) throw notFound('Pedido da lista de espera');
    await this.prisma.waitlistEntry.update({ where: { id }, data: { status: 'removida' } });
    return this.waitList(shopId, entry.day);
  }

  /** Dá a vaga ao pet da espera (se o dia tiver vaga). */
  async promote(
    shopId: string,
    id: string,
    body: { single: boolean; confirmOverCapacity: boolean; notify?: boolean },
    actor: Actor,
  ): Promise<ReserveResult> {
    const entry = await this.prisma.waitlistEntry.findFirst({
      where: { id, shopId, status: { in: [...ACTIVE_WAIT] } },
    });
    if (!entry) throw notFound('Pedido da lista de espera');
    const result = await this.reserve(
      shopId,
      {
        petId: entry.petId,
        day: entry.day,
        repeat: 'dia',
        time: entry.arrivalTime,
        waitlist: false,
        single: body.single,
        confirmOverCapacity: body.confirmOverCapacity,
      },
      actor,
    );
    // 04d: a reserva criada a partir da fila guarda quem deu a vaga, quando e se a equipe marcou
    // avisar o tutor (só registro, sem envio real: PET-40).
    const from = startOfLocalDay(new Date(`${entry.day}T12:00:00Z`), this.tz);
    await this.prisma.appointment.updateMany({
      where: {
        shopId,
        petId: entry.petId,
        startsAt: { gte: from, lt: new Date(from.getTime() + DAY_MS) },
        status: { notIn: ['cancelado', 'faltou'] },
        service: { occupiesSlot: true, serviceLine: 'creche' },
      },
      data: {
        releasedBy: actor.id || null,
        releasedAt: this.clock.now(),
        releaseNotify: body.notify ?? false,
      },
    });
    return result;
  }

  private async markWaitReserved(shopId: string, petId: string, day: string): Promise<void> {
    await this.prisma.waitlistEntry.updateMany({
      where: { shopId, petId, day, status: { in: [...ACTIVE_WAIT] } },
      data: { status: 'reservada' },
    });
  }
}

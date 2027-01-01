import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  DEFAULT_SHOP_RULES,
  ERROR_CODES,
  type OfferService,
  type proposalSchema,
  type Queue,
  type QueueItem,
  type Quote,
  type QuoteCheck,
  type QuoteOptions,
  type QuotePlan,
  type quoteSchema,
  type registerPaymentSchema,
  type RequestLine,
  type RequestProposal,
  type RequestView,
  servicosDaLoja,
  TURMA_LABEL,
  type TutorRequests,
  weekPlanText,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AgendaService } from '../agenda/agenda.service.js';
import { CalendarService } from '../calendar/calendar.service.js';
import { CapacityService } from '../capacity/capacity.service.js';
import { atLocalTime } from '../creche/creche.rules.js';
import { PackageBalanceService, weeklyLimitError } from '../packages/package-balance.service.js';
import { splitByPlan } from '../packages/package-rules.js';
import { isOverdue } from '../rules/booking-rules.js';
import { isClosedWeekday } from '../rules/booking-rules.js';
import { type BookingRules, RulesService } from '../rules/rules.service.js';
import { RequestEmails } from './request-emails.js';
import { transportLabel } from './transport-label.js';

type Quoted = z.output<typeof quoteSchema>;
type Actor = { id: string; allow: boolean };

const DAY_MS = 86_400_000;
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const wd = (day: string) => `${WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]} ${dm(day)}`;
const diff = (a: string, b: string) =>
  Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / DAY_MS,
  );
const span = (a: string, b: string) => (a === b ? dm(a) : `${dm(a)} a ${dm(b)}`);
const bad = (message: string, status = 400): AppError =>
  new AppError(
    status,
    status === 409 ? ERROR_CODES.CAPACITY_FULL : ERROR_CODES.VALIDATION_ERROR,
    message,
  );

type Snapshot = {
  input: Quoted;
  vanIda: { day: string; free: number | null } | null;
  vanVolta: { day: string; free: number | null } | null;
};
type ProposalStore = RequestProposal & { input: Quoted };

const ROW = {
  id: true,
  petId: true,
  kind: true,
  status: true,
  startDay: true,
  endDay: true,
  lines: true,
  total: true,
  snapshot: true,
  proposal: true,
  refusedBy: true,
  refuseReason: true,
  overCapacity: true,
  createdAt: true,
  answeredAt: true,
  paidAmount: true,
  paidDay: true,
  paidMethod: true,
  receiptId: true,
  clientId: true,
  pet: { select: { name: true, breed: true, species: true, client: { select: { name: true } } } },
} satisfies Prisma.BookingRequestSelect;
type Row = Prisma.BookingRequestGetPayload<{ select: typeof ROW }>;

@Injectable()
export class RequestsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(CalendarService) private readonly calendar: CalendarService,
    @Inject(AgendaService) private readonly agenda: AgendaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(RequestEmails) private readonly emails: RequestEmails,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
  ) {}

  private get tz(): string {
    return this.env.SHOP_TIMEZONE;
  }

  /** Mensal com limite (PET-76): o que cada semana do pedido já usou e o que vira diária avulsa. */
  private async planFor(shopId: string, petId: string, days: string[]): Promise<QuotePlan | null> {
    const weeks: QuotePlan['weeks'] = [];
    const singleDays: string[] = [];
    for (const day of days) {
      if (weeks.some((w) => w.from <= day && day <= addDays(w.from, 6))) continue;
      const at = atLocalTime(startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz), '08:00');
      const week = await this.packages.weekBooking(this.prisma, shopId, petId, at);
      if (!week) continue;
      const inWeek = days.filter((d) => week.from <= d && d <= addDays(week.from, 6));
      singleDays.push(...splitByPlan(week.days, inWeek, week.limit).single);
      weeks.push({ from: week.from, used: week.days.size, limit: week.limit });
    }
    return weeks.length ? { weeks, singleDays } : null;
  }

  /** Dias da semana fechados para creche (domingo por padrão), lidos das regras da loja. */
  private async closedWeekdays(shopId: string): Promise<number[]> {
    return (await this.rules.booking(shopId)).closedWeekdays;
  }

  /** Com os dias da van preenchidos, pedido com transporte em dia sem van não vira reserva. */
  private async assertVan(shopId: string, lines: RequestLine[]): Promise<void> {
    const days = lines
      .filter((l) => l.kind === 'transporte_ida' || l.kind === 'transporte_volta')
      .flatMap((l) => (l.day ? [l.day] : []))
      .sort();
    if (!days.length || (await this.rules.booking(shopId)).vanWeekdays === null) return;
    const runs = await this.rules.vanDays(shopId, days[0]!, days[days.length - 1]!);
    const off = days.find((d) => !runs(d));
    if (off) throw bad(`Não há van em ${wd(off)}. Tire o transporte desse trecho.`, 409);
  }

  /* ---------- catálogo e opções do orçamento ---------- */

  private async catalog(shopId: string) {
    const products = await this.prisma.product.findMany({
      where: { shopId, category: 'servico', active: true },
      orderBy: { price: 'asc' },
    });
    const offer = (p: (typeof products)[number], note = ''): OfferService => ({
      productId: p.id,
      name: p.name,
      price: p.price,
      note,
    });
    const isHalf = (p: (typeof products)[number]) => /meia/i.test(p.name);
    const daycare = products.find(
      (p) =>
        p.serviceLine === 'creche' && p.occupiesSlot && p.billingType === 'diaria' && !isHalf(p),
    );
    const half = products.find(
      (p) =>
        p.serviceLine === 'creche' && p.occupiesSlot && p.billingType === 'diaria' && isHalf(p),
    );
    const loja = await this.prisma.shop.findUnique({ where: { id: shopId }, select: { businessTypes: true } });
    const presta = servicosDaLoja(loja?.businessTypes);
    const hotels = products.filter((p) => p.serviceLine === 'hospedagem' && p.occupiesSlot);
    const hotel = presta.hotel ? hotels[0] : undefined;
    const transport = products.filter((p) => p.billingType === 'transporte');
    const extras = products.filter(
      (p) =>
        !p.occupiesSlot &&
        p.serviceLine === 'creche' &&
        p.billingType === 'diaria' &&
        !/consulta|vacina|cl[ií]nic/i.test(p.name) &&
        (presta.banho || !/banho|tosa/i.test(p.name)),
    );
    return {
      products,
      daycare: presta.creche ? daycare : undefined,
      half: presta.creche ? half : undefined,
      hotel,
      transport,
      extras,
      offer,
    };
  }

  async options(shopId: string, clientId: string): Promise<QuoteOptions> {
    const [shop, client, cat, items] = await Promise.all([
      this.prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: { name: true } }),
      this.prisma.client.findFirstOrThrow({
        where: { id: clientId, shopId },
        select: {
          createdAt: true,
          pets: { select: { id: true, name: true, breed: true }, orderBy: { name: 'asc' } },
        },
      }),
      this.catalog(shopId),
      this.calendar.list(shopId),
    ]);
    const prices = [
      ...(cat.daycare ? [cat.daycare] : []),
      ...(cat.half ? [cat.half] : []),
      ...cat.extras,
      ...cat.transport.map((p) => ({ ...p, name: transportLabel(p.name) })),
      ...(cat.hotel ? [cat.hotel] : []),
    ].map((p) => ({ label: p.name, price: p.price }));
    const covered = (kind: string) =>
      items
        .filter((i) => i.kind === kind)
        .flatMap((i) => {
          const out: string[] = [];
          const end = i.endDay ?? i.startDay;
          for (let d = i.startDay, n = 0; d <= end && n < 400; d = addDays(d, 1), n++) out.push(d);
          return out;
        });
    const today = localDay(this.clock.now(), this.tz);
    const horizon = Array.from({ length: 401 }, (_, i) => addDays(today, i));
    const vanRuns = await this.rules.vanDays(shopId, today, horizon[horizon.length - 1]!);
    // Van zerada na exceção da data: o tutor não vê transporte, com ou sem a regra dos dias da semana.
    const vanClosed = await this.prisma.capacityException.findMany({
      where: { shopId, transportSeats: 0, day: { gte: new Date(`${today}T00:00:00Z`) } },
      select: { day: true },
    });
    return {
      shopName: shop.name,
      pets: client.pets,
      daycare: cat.daycare ? cat.offer(cat.daycare, 'Entrada 8h, saída 18h') : null,
      half: cat.half ? cat.offer(cat.half, 'Manhã ou tarde, no dia marcado') : null,
      hotel: cat.hotel ? cat.offer(cat.hotel, 'Entrada 8h, saída 8h do dia seguinte') : null,
      extras: cat.extras.map((p) => cat.offer(p, 'Não ocupa vaga')),
      transport: cat.transport.map((p) => cat.offer(p, 'Por trecho')),
      prices,
      closedDays: covered('sem_creche'),
      noVanDays: [
        ...new Set([
          ...covered('sem_transporte'),
          ...horizon.filter((d) => !vanRuns(d)),
          ...vanClosed.map((e) => e.day.toISOString().slice(0, 10)),
        ]),
      ],
      customerSince: client.createdAt.getUTCFullYear(),
    };
  }

  /* ---------- orçamento ---------- */

  async quote(
    shopId: string,
    clientId: string,
    input: Quoted,
  ): Promise<Quote & { _input: Quoted }> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: input.petId, clientId, client: { shopId } },
      select: { id: true },
    });
    if (!pet) throw notFound('Pet');
    const cat = await this.catalog(shopId);
    const today = localDay(this.clock.now(), this.tz);
    const hotel = input.kind === 'hotel';
    const days = hotel
      ? []
      : [...new Set([input.startDay, ...input.days])].sort().filter((d) => d >= today);
    if (!hotel && !days.length) throw bad('Escolha pelo menos um dia de hoje em diante.');
    if (hotel && input.startDay < today) throw bad('A data de entrada já passou.');

    const lines: RequestLine[] = [];
    const notes: string[] = [];
    const checks: QuoteCheck[] = [];
    let blocked: string | null = null;
    const block = (m: string) => (blocked ??= m);

    const from = input.startDay;
    const last = hotel ? input.endDay! : days[days.length - 1]!;
    const horizon = diff(from, last) + 2;
    if (horizon > 400) throw bad('Período muito longo.');
    const [occupancy, items] = await Promise.all([
      this.capacity.occupancy(shopId, from, horizon),
      this.calendar.list(shopId),
    ]);
    const occ = new Map(occupancy.map((o) => [o.day, o]));
    const closed = (d: string) =>
      items.some(
        (i) => i.kind === 'sem_creche' && i.startDay <= d && d <= (i.endDay ?? i.startDay),
      );
    const vanRuns = await this.rules.vanDays(shopId, from, addDays(last, 1));
    const closedWeekdays = await this.closedWeekdays(shopId);

    const slotDays = hotel
      ? Array.from({ length: diff(input.startDay, input.endDay!) }, (_, i) =>
          addDays(input.startDay, i),
        )
      : days;
    const nights = hotel ? slotDays.length : null;

    if (hotel) {
      if (!cat.hotel) throw bad('Esta creche ainda não oferece hotel.');
      lines.push({
        kind: 'hotel',
        productId: cat.hotel.id,
        label: cat.hotel.name,
        day: null,
        qty: slotDays.length,
        unit: cat.hotel.price,
        total: cat.hotel.price * slotDays.length,
      });
    } else {
      const svc = input.half ? cat.half : cat.daycare;
      if (!svc) throw bad('Esta creche ainda não oferece esse serviço.');
      for (const d of days) {
        lines.push({
          kind: input.half ? 'meia' : 'creche',
          productId: svc.id,
          label: `${svc.name} · ${wd(d)}`,
          day: d,
          qty: 1,
          unit: svc.price,
          total: svc.price,
        });
      }
    }
    // Vaga: o menor número de vagas livres nos dias do pedido.
    const slotFree = slotDays.map((d) => {
      const u = hotel ? occ.get(d)?.boarding : occ.get(d)?.daycare;
      return {
        day: d,
        free: u && u.limit !== null ? u.limit - u.used : null,
        limit: u?.limit ?? null,
      };
    });
    const tightest = slotFree.reduce<(typeof slotFree)[number] | null>(
      (m, s) => (s.free !== null && (m === null || (m.free ?? 0) > s.free) ? s : m),
      null,
    );
    checks.push({
      label: hotel
        ? `Hotel · ${span(input.startDay, addDays(input.endDay!, -1))}`
        : `Creche · ${days.length === 1 ? wd(days[0]!) : `${days.length} dias`}`,
      free: tightest?.free ?? null,
      limit: tightest?.limit ?? null,
      ok: !tightest || (tightest.free ?? 0) >= 1,
    });
    for (const s of slotFree) {
      if (s.free !== null && s.free < 1) block(`Sem vaga em ${wd(s.day)}. Escolha outro dia.`);
      if (!hotel && isClosedWeekday(s.day, closedWeekdays))
        block(`A creche não abre em ${wd(s.day)}.`);
      if (!hotel && closed(s.day)) block(`A creche não abre em ${wd(s.day)}.`);
    }

    // Extras (banho e tosa etc.) no primeiro dia.
    for (const id of input.extras) {
      const p = cat.extras.find((x) => x.id === id);
      if (!p) throw bad('Serviço extra inválido.');
      lines.push({
        kind: 'extra',
        productId: p.id,
        label: p.name,
        day: hotel ? input.endDay! : days[0]!,
        qty: 1,
        unit: p.price,
        total: p.price,
      });
    }

    // Transporte por trecho: na creche, em cada dia; no hotel, ida na entrada e volta na saída.
    if ((input.ida || input.volta) && !input.transportId)
      throw bad('Escolha a faixa de distância do transporte.');
    if (input.transportId && (input.ida || input.volta)) {
      const t = cat.transport.find((x) => x.id === input.transportId);
      if (!t) throw bad('Transporte inválido.');
      const legs: { kind: 'transporte_ida' | 'transporte_volta'; day: string; name: string }[] = [];
      if (hotel) {
        if (input.ida) legs.push({ kind: 'transporte_ida', day: input.startDay, name: 'ida' });
        if (input.volta) legs.push({ kind: 'transporte_volta', day: input.endDay!, name: 'volta' });
      } else
        for (const d of days) {
          if (input.ida) legs.push({ kind: 'transporte_ida', day: d, name: 'ida' });
          if (input.volta) legs.push({ kind: 'transporte_volta', day: d, name: 'volta' });
        }
      for (const l of legs) {
        lines.push({
          kind: l.kind,
          productId: t.id,
          label: `Transporte, ${l.name} · ${wd(l.day)}`,
          day: l.day,
          qty: 1,
          unit: t.price,
          total: t.price,
        });
        const u = occ.get(l.day)?.transport;
        const free = u && u.limit !== null ? u.limit - u.used : null;
        checks.push({
          label: `Van ${l.name} · ${wd(l.day)}`,
          free,
          limit: u?.limit ?? null,
          ok: free === null || free >= 1,
        });
        if (!vanRuns(l.day)) block(`Não há van em ${wd(l.day)}. Tire o transporte desse trecho.`);
        else if (u && u.limit === 0) block('A creche ainda não tem lugares na van.');
        else if (free !== null && free < 1)
          block(`A van de ${wd(l.day)} está cheia. Tire o transporte desse trecho para enviar.`);
      }
    }
    const plan = hotel ? null : await this.planFor(shopId, input.petId, days);
    for (const l of lines) {
      if ((l.kind === 'creche' || l.kind === 'meia') && l.day && plan?.singleDays.includes(l.day))
        l.label += ' · diária avulsa';
    }
    const total = lines.reduce((s, l) => s + l.total, 0);
    return {
      plan,
      lines,
      total,
      nights,
      days: hotel ? 1 : days.length,
      checks,
      blocked,
      notes,
      _input: { ...input, days: hotel ? [] : days },
    };
  }

  async send(shopId: string, clientId: string, input: Quoted): Promise<RequestView> {
    const q = await this.quote(shopId, clientId, input);
    if (q.blocked) throw bad(q.blocked, 409);
    if (q.plan?.singleDays.length && !input.single) throw weeklyLimitError();
    const norm = q._input;
    const hotel = norm.kind === 'hotel';
    const ida = q.lines.find((l) => l.kind === 'transporte_ida');
    const volta = q.lines.find((l) => l.kind === 'transporte_volta');
    const free = async (day: string | undefined) => {
      if (!day) return null;
      const u = (await this.capacity.occupancy(shopId, day, 1))[0]?.transport;
      return { day, free: u && u.limit !== null ? u.limit - u.used : null };
    };
    const snapshot: Snapshot = {
      input: norm,
      vanIda: await free(ida?.day ?? undefined),
      vanVolta: await free(volta?.day ?? undefined),
    };
    const created = await this.prisma.bookingRequest.create({
      data: {
        shopId,
        clientId,
        petId: norm.petId,
        kind: norm.kind,
        startDay: hotel ? norm.startDay : norm.days[0]!,
        endDay: hotel ? norm.endDay! : norm.days[norm.days.length - 1]!,
        lines: q.lines,
        total: q.total,
        snapshot: snapshot,
      },
      select: ROW,
    });
    return this.view(created);
  }

  /* ---------- visões ---------- */

  private title(r: { kind: string; startDay: string; endDay: string }): string {
    return r.kind === 'hotel'
      ? `Hotel, ${span(r.startDay, r.endDay)}`
      : `Creche, ${span(r.startDay, r.endDay)}`;
  }

  private view(r: Row): RequestView {
    const proposal = r.proposal as unknown as ProposalStore | null;
    return {
      id: r.id,
      petId: r.petId,
      petName: r.pet.name,
      breed: r.pet.breed,
      species: r.pet.species,
      tutorName: r.pet.client.name,
      kind: r.kind,
      status: r.status,
      startDay: r.startDay,
      endDay: r.endDay,
      title: this.title(r),
      lines: r.lines as unknown as RequestLine[],
      total: r.total,
      createdAt: r.createdAt.toISOString(),
      answeredAt: r.answeredAt?.toISOString() ?? null,
      proposal: proposal
        ? {
            lines: proposal.lines,
            total: proposal.total,
            startDay: proposal.startDay,
            endDay: proposal.endDay,
            message: proposal.message,
            changes: proposal.changes,
          }
        : null,
      refusedBy: (r.refusedBy as 'creche' | 'tutor' | null) ?? null,
      refuseReason: r.refuseReason,
      overCapacity: r.overCapacity,
      payment:
        r.paidAmount !== null && r.paidDay && r.paidMethod
          ? { amount: r.paidAmount, day: r.paidDay, method: r.paidMethod, receipt: r.receiptId ?? '' }
          : null,
    };
  }

  async tutorList(shopId: string, clientId: string): Promise<TutorRequests> {
    const rows = await this.prisma.bookingRequest.findMany({
      where: { shopId, clientId },
      select: ROW,
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return { requests: rows.map((r) => this.view(r)) };
  }

  private async get(shopId: string, id: string, clientId?: string): Promise<Row> {
    const row = await this.prisma.bookingRequest.findFirst({
      where: { id, shopId, ...(clientId ? { clientId } : {}) },
      select: ROW,
    });
    if (!row) throw notFound('Pedido');
    return row;
  }

  /* ---------- fila da creche ---------- */

  async queue(shopId: string): Promise<Queue> {
    const now = this.clock.now();
    const [rows, rules, limits] = await Promise.all([
      this.prisma.bookingRequest.findMany({
        where: { shopId },
        select: ROW,
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
      this.prisma.shopRules.findUnique({ where: { shopId } }),
      this.capacity.limits(shopId),
    ]);
    const shopRules = rules ?? { ...DEFAULT_SHOP_RULES };
    const booking = await this.rules.booking(shopId);
    const pendingRows = rows.filter((r) => r.status === 'pendente');
    const pending: QueueItem[] = [];
    for (const r of pendingRows)
      pending.push(await this.queueItem(shopId, r, shopRules.overbookPercent, booking));
    return {
      today: localDay(now, this.tz),
      now: now.toISOString(),
      pending,
      waitingTutor: rows.filter((r) => r.status === 'aguardando_tutor').map((r) => this.view(r)),
      recent: rows
        .filter((r) => r.status === 'confirmada' || r.status === 'recusada')
        .sort((a, b) => (b.answeredAt?.getTime() ?? 0) - (a.answeredAt?.getTime() ?? 0))
        .slice(0, 8)
        .map((r) => this.view(r)),
      payments: rows
        .filter((r) => r.status === 'pendente' || r.status === 'confirmada')
        .sort((a, b) => Number(a.paidAmount !== null) - Number(b.paidAmount !== null) || b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 30)
        .map((r) => this.view(r)),
      rules: {
        daycareSlots: limits.daycareCapacity ?? shopRules.daycareSlots,
        boardingSlots: limits.boardingCapacity ?? shopRules.boardingSlots,
        vanSeats: limits.transportSeats ?? shopRules.vanSeats,
        overbookPercent: shopRules.overbookPercent,
      },
    };
  }

  private async queueItem(
    shopId: string,
    r: Row,
    overbookPercent: number,
    booking: BookingRules,
  ): Promise<QueueItem> {
    const snap = r.snapshot as unknown as Snapshot;
    const input = snap.input;
    const hotel = r.kind === 'hotel';
    const slotDays = hotel
      ? Array.from({ length: diff(r.startDay, r.endDay) }, (_, i) => addDays(r.startDay, i))
      : input.days;
    const occ = await this.capacity.occupancy(shopId, r.startDay, diff(r.startDay, r.endDay) + 2);
    const by = new Map(occ.map((o) => [o.day, o]));
    const checks: QueueItem['checks'] = [];
    const slotUse = slotDays
      .map((d) => (hotel ? by.get(d)?.boarding : by.get(d)?.daycare))
      .filter(Boolean);
    const free = slotUse.reduce<number | null>(
      (m, u) => (u!.limit === null ? m : Math.min(m ?? Infinity, u!.limit - u!.used)),
      null,
    );
    const limit = slotUse[0]?.limit ?? null;
    const dayFits = free === null || free >= 1;
    // Dia fechado da loja (domingo por padrão): o pedido não cabe como está.
    const closedDay = hotel
      ? null
      : slotDays.find((d) => isClosedWeekday(d, booking.closedWeekdays));
    if (closedDay)
      checks.push({
        text: `A creche não abre em ${wd(closedDay)}.`,
        tone: 'danger',
      });
    // Lotação da turma do pet (PET-120): a mesma conta que a reserva faz, só para creche.
    const turma = hotel ? null : await this.capacity.turmaLoad(shopId, r.petId, slotDays);
    const turmaFull = !!turma && turma.used >= turma.limit;
    const fits = dayFits && !turmaFull && !closedDay;
    const label = hotel
      ? `Vaga ${r.startDay.slice(8)}–${span(r.startDay, r.endDay).split(' a ').pop()}`
      : `Vaga ${slotDays.length === 1 ? dm(slotDays[0]!) : `${slotDays.length} dias`}`;
    checks.push({
      text:
        free === null
          ? `${label}: sem limite cadastrado`
          : dayFits
            ? `${label}: ${free} de ${limit} livres`
            : `${label}: ${limit} de ${limit} ocupadas`,
      tone: dayFits ? 'ok' : 'danger',
    });
    if (turma)
      checks.push({
        text: `${TURMA_LABEL[turma.turma]}: ${Math.min(turma.used, turma.limit)} de ${turma.limit} ocupadas`,
        tone: turmaFull ? 'danger' : 'ok',
      });
    const changed: string[] = [];
    const vanFull = (leg: Snapshot['vanIda']): boolean => {
      if (!leg) return false;
      const u = by.get(leg.day)?.transport;
      const nowFree = u && u.limit !== null ? u.limit - u.used : null;
      const full = nowFree !== null && nowFree < 1;
      checks.push({
        text: `Van ${leg === snap.vanVolta ? 'volta' : 'ida'} ${wd(leg.day)}: ${full ? 'cheia agora' : nowFree === null ? 'sem limite' : `${nowFree} de ${u?.limit} lugares`}`,
        tone: full ? 'danger' : 'ok',
      });
      if (full && (leg.free === null || leg.free > 0))
        changed.push(
          `Quando ${r.pet.client.name.split(' ')[0]} enviou, havia ${leg.free ?? 'vários'} lugares na van de ${wd(leg.day)}. Agora está cheia.`,
        );
      return full;
    };
    const vanIdaFull = vanFull(snap.vanIda);
    const vanVoltaFull = vanFull(snap.vanVolta);
    const plan = hotel ? null : await this.planFor(shopId, r.petId, input.days);
    for (const week of plan?.weeks ?? []) {
      const single = plan!.singleDays.filter(
        (d) => week.from <= d && d <= addDays(week.from, 6),
      );
      checks.push({
        text: `Mensal: ${weekPlanText(week)}${single.length ? `; ${single.map(wd).join(', ')} como diária avulsa` : ''}`,
        tone: single.length ? 'warn' : 'ok',
      });
    }
    let noVanLeg = false;
    const transport = (r.lines as unknown as RequestLine[]).filter(
      (l) => l.kind === 'transporte_ida' || l.kind === 'transporte_volta',
    );
    if (booking.vanWeekdays !== null && transport.length) {
      const runs = await this.rules.vanDays(shopId, r.startDay, r.endDay);
      for (const d of new Set(transport.flatMap((l) => (l.day && !runs(l.day) ? [l.day] : [])))) {
        noVanLeg = true;
        checks.push({ text: `Van ${wd(d)}: não roda nesse dia`, tone: 'danger' });
      }
    }
    const ceiling = limit === null ? null : Math.ceil((limit * overbookPercent) / 100);
    const worstUsed = slotUse.reduce((m, u) => Math.max(m, u!.used), 0);
    // Vagas livres até o teto de encaixe (teto menos as ocupadas), no pior dia do pedido.
    const freeSlots =
      slotUse.length && slotUse.every((u) => u!.limit !== null)
        ? Math.min(
            ...slotUse.map((u) => Math.ceil((u!.limit! * overbookPercent) / 100) - u!.used),
          )
        : null;
    return {
      ...this.view(r),
      checks,
      changed,
      fits,
      freeSlots,
      slotLimit: ceiling,
      // Encaixa só se cada limite estourado ainda está dentro do teto (dia e turma).
      canOverbook:
        !fits &&
        (dayFits || (ceiling !== null && worstUsed + 1 <= ceiling)) &&
        (!turmaFull || turma.used + 1 <= Math.ceil((turma.limit * overbookPercent) / 100)),
      vanIdaFull,
      vanVoltaFull,
      noVanDay: noVanLeg,
      overdue: isOverdue(r.createdAt, booking.responseHours, this.clock.now()),
    };
  }

  /* ---------- respostas da creche ---------- */

  async refuse(shopId: string, id: string, reason: string): Promise<RequestView> {
    const r = await this.get(shopId, id);
    if (r.status !== 'pendente' && r.status !== 'aguardando_tutor')
      throw bad('Esse pedido já foi respondido.', 409);
    const row = await this.prisma.bookingRequest.update({
      where: { id },
      data: {
        status: 'recusada',
        refusedBy: 'creche',
        refuseReason: reason || 'A creche não conseguiu atender esse pedido.',
        answeredAt: this.clock.now(),
      },
      select: ROW,
    });
    return this.answered(shopId, r.clientId, row);
  }

  /** PET-6: anota o pagamento. Não confirma o pedido, e confirmar não marca como pago. */
  async registerPayment(
    shopId: string,
    id: string,
    userId: string,
    input: z.output<typeof registerPaymentSchema>,
  ): Promise<RequestView> {
    const r = await this.get(shopId, id);
    if (r.status !== 'pendente' && r.status !== 'confirmada')
      throw bad('Só dá para anotar pagamento de pedido pendente ou confirmado.', 409);
    if (r.paidAmount !== null) throw bad('Esse pedido já tem pagamento anotado.', 409);
    if (input.day > localDay(this.clock.now(), this.tz))
      throw bad('A data do pagamento não pode ser no futuro.');
    const used = async () => {
      const other = await this.prisma.bookingRequest.findFirst({
        where: { shopId, receiptId: input.receipt },
        select: ROW,
      });
      if (!other) return;
      const v = this.view(other);
      throw new AppError(
        409,
        ERROR_CODES.VALIDATION_ERROR,
        `Esse comprovante já foi usado na reserva de ${v.petName}: ${v.title}.`,
      );
    };
    await used();
    try {
      // A condição paidAmount null impede dois registros ao mesmo tempo no mesmo pedido.
      const done = await this.prisma.bookingRequest.updateMany({
        where: { id, shopId, paidAmount: null },
        data: {
          paidAmount: input.amount,
          paidDay: input.day,
          paidMethod: input.method,
          receiptId: input.receipt,
          paidBy: userId,
        },
      });
      if (!done.count) throw bad('Esse pedido já tem pagamento anotado.', 409);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') await used();
      throw e;
    }
    return this.view(await this.get(shopId, id));
  }

  async undoPayment(shopId: string, id: string): Promise<RequestView> {
    await this.get(shopId, id);
    const done = await this.prisma.bookingRequest.updateMany({
      where: { id, shopId, paidAmount: { not: null } },
      data: { paidAmount: null, paidDay: null, paidMethod: null, receiptId: null, paidBy: null },
    });
    if (!done.count) throw bad('Esse pedido não tem pagamento anotado.', 409);
    return this.view(await this.get(shopId, id));
  }

  /** Confirma como o tutor pediu. `overbook` (dono e gerente) encaixa acima do limite. */
  async confirm(shopId: string, id: string, actor: Actor, overbook: boolean): Promise<RequestView> {
    const r = await this.get(shopId, id);
    if (r.status !== 'pendente') throw bad('Esse pedido já foi respondido.', 409);
    if (overbook && !actor.allow)
      throw new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Só o dono e o gerente podem encaixar acima do limite.',
      );
    const snap = r.snapshot as unknown as Snapshot;
    await this.assertVan(shopId, r.lines as unknown as RequestLine[]);
    const ids = await this.book(
      shopId,
      r.clientId,
      snap.input,
      r.lines as unknown as RequestLine[],
      actor,
      overbook,
      r.id,
    );
    const row = await this.prisma.bookingRequest.update({
      where: { id },
      data: {
        status: 'confirmada',
        answeredAt: this.clock.now(),
        appointmentIds: ids,
        overCapacity: overbook,
      },
      select: ROW,
    });
    return this.answered(shopId, r.clientId, row);
  }

  /** Confirma mudando algo: tira a van de um trecho e/ou troca as datas; o tutor decide. */
  async propose(
    shopId: string,
    id: string,
    body: z.output<typeof proposalSchema>,
  ): Promise<RequestView> {
    const r = await this.get(shopId, id);
    if (r.status !== 'pendente') throw bad('Esse pedido já foi respondido.', 409);
    const snap = r.snapshot as unknown as Snapshot;
    const hotel = r.kind === 'hotel';
    const input: Quoted = { ...snap.input };
    const changes: string[] = [];
    for (const leg of body.removeLegs) {
      if (leg === 'ida' && input.ida) {
        input.ida = false;
        changes.push('Sem transporte na ida');
      }
      if (leg === 'volta' && input.volta) {
        input.volta = false;
        changes.push('Sem transporte na volta');
      }
    }
    if (
      body.newStartDay &&
      (hotel ? body.newStartDay !== input.startDay : body.newStartDay !== input.days[0])
    ) {
      if (hotel) {
        const len = diff(input.startDay, input.endDay!);
        input.startDay = body.newStartDay;
        input.endDay = body.newEndDay ?? addDays(body.newStartDay, len);
      } else {
        const shift = diff(input.days[0]!, body.newStartDay);
        input.days = input.days.map((d) => addDays(d, shift));
        input.startDay = input.days[0]!;
      }
      changes.push(
        `Datas trocadas para ${hotel ? span(input.startDay, input.endDay!) : span(input.days[0]!, input.days[input.days.length - 1]!)}`,
      );
    } else if (hotel && body.newEndDay && body.newEndDay !== input.endDay) {
      input.endDay = body.newEndDay;
      changes.push(`Saída trocada para ${dm(body.newEndDay)}`);
    }
    if (!hotel && body.half !== undefined && body.half !== input.half) {
      input.half = body.half;
      changes.push(body.half ? 'Meia diária (5 horas)' : 'Diária inteira');
    }
    if (!changes.length) throw bad('Escolha pelo menos uma mudança, ou use Confirmar como pedido.');
    const q = await this.quote(shopId, r.clientId, input);
    if (q.blocked) throw bad(q.blocked, 409);
    // O tutor precisa ver, antes de aceitar, o que entra fora do plano.
    for (const d of q.plan?.singleDays ?? []) changes.push(`${wd(d)} como diária avulsa`);
    const store: ProposalStore = {
      lines: q.lines,
      total: q.total,
      startDay: hotel ? q._input.startDay : q._input.days[0]!,
      endDay: hotel ? q._input.endDay! : q._input.days[q._input.days.length - 1]!,
      message: body.message,
      changes,
      input: q._input,
    };
    const row = await this.prisma.bookingRequest.update({
      where: { id },
      data: {
        status: 'aguardando_tutor',
        proposal: store,
        answeredAt: this.clock.now(),
      },
      select: ROW,
    });
    return this.answered(shopId, r.clientId, row);
  }

  /* ---------- respostas do tutor ---------- */

  async tutorCancel(shopId: string, clientId: string, id: string): Promise<RequestView> {
    const r = await this.get(shopId, id, clientId);
    if (r.status !== 'pendente')
      throw bad('Só dá para cancelar pedido que ainda não foi respondido.', 409);
    const row = await this.prisma.bookingRequest.update({
      where: { id },
      data: { status: 'cancelada', refusedBy: 'tutor', answeredAt: this.clock.now() },
      select: ROW,
    });
    return this.view(row);
  }

  async tutorRefuse(shopId: string, clientId: string, id: string): Promise<RequestView> {
    const r = await this.get(shopId, id, clientId);
    if (r.status !== 'aguardando_tutor')
      throw bad('Esse pedido não está esperando a sua resposta.', 409);
    const row = await this.prisma.bookingRequest.update({
      where: { id },
      data: {
        status: 'recusada',
        refusedBy: 'tutor',
        refuseReason: 'Mudança recusada pelo tutor.',
        answeredAt: this.clock.now(),
      },
      select: ROW,
    });
    return this.view(row);
  }

  async tutorAccept(shopId: string, clientId: string, id: string): Promise<RequestView> {
    const r = await this.get(shopId, id, clientId);
    if (r.status !== 'aguardando_tutor')
      throw bad('Esse pedido não está esperando a sua resposta.', 409);
    const proposal = r.proposal as unknown as ProposalStore;
    // Antes do try: dia sem van não é "vagas acabaram", e o pedido continua aberto.
    await this.assertVan(shopId, proposal.lines);
    try {
      const ids = await this.book(
        shopId,
        clientId,
        proposal.input,
        proposal.lines,
        { id: '', allow: false },
        false,
        r.id,
      );
      const row = await this.prisma.bookingRequest.update({
        where: { id },
        data: {
          status: 'confirmada',
          appointmentIds: ids,
          answeredAt: this.clock.now(),
          startDay: proposal.startDay,
          endDay: proposal.endDay,
          lines: proposal.lines,
          total: proposal.total,
        },
        select: ROW,
      });
      return this.answered(shopId, clientId, row);
    } catch (e) {
      if (!(e instanceof AppError) || e.getStatus() !== 409) throw e;
      const row = await this.prisma.bookingRequest.update({
        where: { id },
        data: {
          status: 'recusada',
          refusedBy: 'creche',
          refuseReason: 'As vagas acabaram antes da sua resposta. A creche vai falar com você.',
          answeredAt: this.clock.now(),
        },
        select: ROW,
      });
      return this.answered(shopId, clientId, row);
    }
  }

  /** Resposta que muda a situação do pedido: avisa o tutor por e-mail (PET-10). */
  private async answered(shopId: string, clientId: string, row: Row): Promise<RequestView> {
    const view = this.view(row);
    await this.emails.notify(shopId, clientId, view);
    return view;
  }

  /* ---------- vira reserva ---------- */

  private async book(
    shopId: string,
    clientId: string,
    input: Quoted,
    lines: RequestLine[],
    actor: Actor,
    overbook: boolean,
    requestId: string,
  ): Promise<string[]> {
    const ids: string[] = [];
    const hotel = input.kind === 'hotel';
    const note = `Pedido ${requestId.slice(0, 8)}`;
    const at = (day: string, hhmm: string) =>
      atLocalTime(startOfLocalDay(new Date(`${day}T12:00:00Z`), this.tz), hhmm);
    const main = lines.find(
      (l) =>
        l.kind === 'hotel' ||
        l.kind === 'creche' ||
        l.kind === 'meia' ||
        (l.kind as string) === 'meiaDiaria',
    );
    if (!main) throw bad('Pedido sem serviço principal.');
    // Confirmar e aceitar revalidam o dia fechado: o domingo pode ter fechado depois do envio.
    if (!hotel) {
      const closedWeekdays = await this.closedWeekdays(shopId);
      const closedDay = input.days.find((d) => isClosedWeekday(d, closedWeekdays));
      if (closedDay)
        throw bad(`A creche não abre em ${wd(closedDay)}. Escolha outro dia.`, 409);
    }
    const create = async (
      serviceId: string,
      startsAt: Date,
      extra: { endsAt?: Date; durationMinutes?: number; withTransport: boolean },
    ) => {
      const created = await this.agenda.create(
        shopId,
        {
          clientId,
          petId: input.petId,
          serviceId,
          employeeId: null,
          startsAt: startsAt.toISOString(),
          ...(extra.endsAt ? { endsAt: extra.endsAt.toISOString() } : {}),
          ...(extra.durationMinutes ? { durationMinutes: extra.durationMinutes } : {}),
          notes: note,
          withTransport: extra.withTransport,
          confirmOverCapacity: overbook,
        },
        actor,
      );
      await this.prisma.appointment.update({
        where: { id: created.id },
        data: { status: 'confirmado' },
      });
      ids.push(created.id);
    };
    try {
      if (hotel) {
        await create(main.productId, at(input.startDay, '08:00'), {
          endsAt: at(input.endDay!, '08:00'),
          withTransport: input.ida || input.volta,
        });
      } else {
        const svc = await this.prisma.product.findUniqueOrThrow({
          where: { id: main.productId },
          select: { durationMinutes: true },
        });
        for (const d of input.days)
          await create(main.productId, at(d, '08:00'), {
            durationMinutes:
              svc.durationMinutes ??
              (main.kind === 'meia' || (main.kind as string) === 'meiaDiaria' ? 300 : 600),
            withTransport: input.ida || input.volta,
          });
      }
      for (const l of lines.filter((x) => x.kind === 'extra')) {
        const p = await this.prisma.product.findUniqueOrThrow({
          where: { id: l.productId },
          select: { durationMinutes: true },
        });
        await create(l.productId, at(l.day ?? input.startDay, '10:00'), {
          durationMinutes: p.durationMinutes ?? 60,
          withTransport: false,
        });
      }
    } catch (e) {
      // desfaz o que já foi criado se uma das reservas falhar (vaga encheu no meio)
      if (ids.length)
        await this.prisma.appointment.deleteMany({ where: { id: { in: ids }, shopId } });
      throw e;
    }
    return ids;
  }
}

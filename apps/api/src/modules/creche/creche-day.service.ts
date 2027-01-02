import { Inject, Injectable } from '@nestjs/common';
import {
  type DayStep,
  type EntryPrep,
  type EntryResult,
  type entrySchema,
  ERROR_CODES,
  type ExitPrep,
  type exitSchema,
  type Hoje,
  type HojeNextDay,
  type HojePet,
  type HojeSearchHit,
  type PersonOption,
  servicosDaLoja,
  type VaccineStatus,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { fold } from '../../common/fold.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { AppointmentStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CapacityService } from '../capacity/capacity.service.js';
import { PackageBalanceService } from '../packages/package-balance.service.js';
import { RulesService } from '../rules/rules.service.js';
import { ageText, atLocalTime, expiredText, hhmmOf, vaccineStatus } from './creche.rules.js';
import { CrechePlantaService } from './creche-planta.service.js';
import { CrecheTurmasService, turmaFor } from './creche-turmas.service.js';

type EntryBody = z.output<typeof entrySchema>;
type ExitBody = z.output<typeof exitSchema>;

const DAY_MS = 86_400_000;

const APPT = {
  id: true,
  petId: true,
  startsAt: true,
  status: true,
  planCoverage: true,
  arrivedAt: true,
  roomKey: true,
  arrivedByName: true,
  departedAt: true,
  readyAt: true,
  belongings: true,
  notes: true,
  withTransport: true,
  arrivalNote: true,
  vaccineOverride: true,
  arrivedNoReservation: true,
  arrivedNoBalance: true,
  pet: {
    select: {
      id: true,
      name: true,
      species: true,
      breed: true,
      birthDate: true,
      weightKg: true,
      size: true,
      allergies: true,
      termSignedOn: true,
      client: { select: { id: true, name: true, phone: true } },
    },
  },
  service: { select: { serviceLine: true, occupiesSlot: true, performerRole: true } },
} as const;

/** O que entra no quadro: creche e hotel (ocupam vaga) e o banho avulso (não conta na lotação). */
const ON_BOARD = { OR: [{ occupiesSlot: true }, { performerRole: 'banho' as const }] };

const lineOfService = (s: {
  serviceLine: string;
  occupiesSlot: boolean;
}): 'creche' | 'hospedagem' | 'banho' =>
  s.occupiesSlot ? (s.serviceLine === 'hospedagem' ? 'hospedagem' : 'creche') : 'banho';

/** Status de quem está em atendimento (entrou e ainda não saiu). */
const IN_SERVICE: AppointmentStatus[] = ['em_atendimento', 'pronto'];

const STEP_SELECT = {
  id: true,
  status: true,
  startsAt: true,
  arrivedAt: true,
  readyAt: true,
  departedAt: true,
} as const;

/** Entrada gravada, ou a hora marcada para quem a Agenda avançou de status sem registrar entrada. */
const arrivalOf = (a: { arrivedAt: Date | null; status: AppointmentStatus; startsAt: Date }) =>
  a.arrivedAt ?? (IN_SERVICE.includes(a.status) || a.status === 'concluido' ? a.startsAt : null);

const changed = (): AppError =>
  new AppError(409, ERROR_CODES.INVALID_STATUS, 'O atendimento mudou. Atualize o quadro.');

const validation = (message: string): AppError =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, message);

@Injectable()
export class CrecheDayService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(ENV) private readonly env: Env,
    @Inject(CrecheTurmasService) private readonly turmas: CrecheTurmasService,
    @Inject(CrechePlantaService) private readonly planta: CrechePlantaService,
  ) {}

  private get tz(): string {
    return this.env.SHOP_TIMEZONE;
  }

  /** Intervalo UTC do dia local da loja. */
  private dayRange(now: Date): { today: string; from: Date; to: Date } {
    const from = startOfLocalDay(now, this.tz);
    return { today: localDay(now, this.tz), from, to: new Date(from.getTime() + DAY_MS) };
  }

  async vaccines(
    shopId: string,
    petIds: string[],
    today: string,
  ): Promise<Map<string, VaccineStatus>> {
    const rows = petIds.length
      ? await this.prisma.vaccination.findMany({
          where: { shopId, petId: { in: petIds } },
          select: { petId: true, vaccine: true, appliedAt: true, nextDoseAt: true },
        })
      : [];
    const by = new Map<string, typeof rows>();
    for (const r of rows) by.set(r.petId, [...(by.get(r.petId) ?? []), r]);
    return new Map(petIds.map((id) => [id, vaccineStatus(by.get(id) ?? [], today)]));
  }

  async balanceLabel(
    shopId: string,
    petId: string,
    planCoverage?: boolean | null,
  ): Promise<string> {
    // Reservado como diária avulsa (PET-115): o dia não gasta o mensal.
    if (planCoverage === false) return 'Avulsa';
    const b = await this.packages.petBalance(shopId, petId);
    if (!b || !b.purchases.length) return 'Avulsa';
    const first = b.purchases[0]!;
    const bought = await this.prisma.packagePurchase.findUnique({
      where: { id: first.id },
      select: { daysBought: true },
    });
    if (first.kind === 'mensal' || !bought?.daysBought)
      return b.available > 0 ? 'Mensal' : 'Avulsa';
    return `${b.available} de ${bought.daysBought}`;
  }

  /**
   * Quem conta no quadro de hoje: o que começa hoje, quem já está na casa (hóspede de dias
   * anteriores, ainda sem saída) e quem saiu hoje, mesmo que a entrada seja de outro dia.
   */
  private onTheDay(shopId: string, from: Date, to: Date) {
    return {
      shopId,
      status: { notIn: ['cancelado' as const, 'faltou' as const] },
      service: ON_BOARD,
      OR: [
        { startsAt: { gte: from, lt: to } },
        // Na casa: entrou e não saiu. Visita antiga já paga (concluída) sem saída gravada não volta.
        {
          arrivedAt: { not: null },
          departedAt: null,
          OR: [{ status: { in: IN_SERVICE } }, { arrivedAt: { gte: from } }],
        },
        { departedAt: { gte: from, lt: to } },
      ],
    };
  }

  /**
   * Outro dia (setas do quadro): só o que toca aquela data. Reservas do dia, estadias que cobrem
   * a data (ainda sem saída ou com saída a partir dela) e saídas feitas nela. Quem está na casa
   * hoje não aparece em um dia que a estadia não cobre.
   */
  private onOtherDay(shopId: string, from: Date, to: Date) {
    return {
      shopId,
      status: { notIn: ['cancelado' as const, 'faltou' as const] },
      service: ON_BOARD,
      OR: [
        { startsAt: { gte: from, lt: to } },
        {
          startsAt: { lt: from },
          endsAt: { gt: from },
          OR: [{ departedAt: null }, { departedAt: { gte: from } }],
        },
        { departedAt: { gte: from, lt: to } },
      ],
    };
  }

  /** Atendimentos de creche e hotel do dia que contam presença (sem cancelados nem faltas). */
  private async dayAppointments(shopId: string, from: Date, to: Date, isToday = true) {
    return this.prisma.appointment.findMany({
      where: isToday ? this.onTheDay(shopId, from, to) : this.onOtherDay(shopId, from, to),
      select: APPT,
      orderBy: { startsAt: 'asc' },
    });
  }

  /** "Pacote 8 · saldo 3", "Mensal" ou "Diária avulsa" (tela de vagas). */
  async packageLabel(
    shopId: string,
    petId: string,
    planCoverage?: boolean | null,
  ): Promise<string> {
    if (planCoverage === false) return 'Diária avulsa';
    const b = await this.packages.petBalance(shopId, petId);
    if (!b || !b.purchases.length) return 'Diária avulsa';
    const first = b.purchases[0]!;
    const bought = await this.prisma.packagePurchase.findUnique({
      where: { id: first.id },
      select: { daysBought: true, expiresAt: true },
    });
    if (first.kind === 'mensal') {
      // O mensal não tem número de diárias (saldo ilimitado no mês): mostra a validade.
      return bought?.expiresAt
        ? `Mensal · vale até ${bought.expiresAt.toISOString().slice(8, 10)}/${bought.expiresAt.toISOString().slice(5, 7)}`
        : 'Mensal';
    }
    return `Pacote ${bought?.daysBought ?? ''} · saldo ${b.available}`.replace(
      'Pacote  ·',
      'Pacote ·',
    );
  }

  async hoje(shopId: string, dia?: string): Promise<Hoje> {
    const now = this.clock.now();
    const real = this.dayRange(now);
    // Outro dia: o quadro mostra as reservas e as saídas daquela data (sem "agora").
    const isToday = !dia || dia === real.today;
    const { today, from, to } = isToday ? real : this.dayRange(new Date(`${dia}T12:00:00Z`));
    const dayRows = await this.dayAppointments(shopId, from, to, isToday);
    // Quem tem creche ou hotel no dia não ganha etiqueta de banho: o banho vira informação da
    // etiqueta ("banho 14h30"). "Só banho" fica para quem só tem banho.
    const isBath = (r: (typeof dayRows)[number]) => lineOfService(r.service) === 'banho';
    const withMain = new Set(dayRows.filter((r) => !isBath(r)).map((r) => r.petId));
    const bathTime = new Map<string, string>();
    for (const r of dayRows) {
      if (isBath(r) && withMain.has(r.petId) && !r.departedAt && !bathTime.has(r.petId))
        bathTime.set(r.petId, hhmmOf(r.startsAt, this.tz));
    }
    const rows = dayRows.filter((r) => !(isBath(r) && withMain.has(r.petId)));
    const vac = await this.vaccines(shopId, [...new Set(rows.map((r) => r.petId))], today);
    const shopRules = await this.rules.forCheck(shopId);

    const toPet = async (r: (typeof rows)[number]): Promise<HojePet> => ({
      bath: bathTime.get(r.petId) ?? null,
      carriedOver: !!r.arrivedAt && r.arrivedAt < from,
      appointmentId: r.id,
      petId: r.petId,
      petName: r.pet.name,
      species: r.pet.species,
      breed: r.pet.breed,
      ageText: ageText(r.pet.birthDate, today),
      tutorName: r.pet.client.name,
      time: hhmmOf(r.arrivedAt ?? r.startsAt, this.tz),
      vaccine: vac.get(r.petId)!,
      balance: await this.balanceLabel(shopId, r.petId, r.planCoverage),
      line: lineOfService(r.service),
      arrivedAt: r.arrivedAt ? hhmmOf(r.arrivedAt, this.tz) : null,
      readyAt: r.readyAt ? hhmmOf(r.readyAt, this.tz) : null,
      departedAt: r.departedAt ? hhmmOf(r.departedAt, this.tz) : null,
      tutorPhone: r.pet.client.phone,
      allergies: r.pet.allergies,
      notes: [r.notes, r.arrivalNote]
        .map((t) => t.trim())
        .filter(Boolean)
        .join(' · '),
      belongings: r.belongings,
      termSignedOn: r.pet.termSignedOn ? r.pet.termSignedOn.toISOString().slice(0, 10) : null,
      vaccineOverride: r.vaccineOverride,
      noReservation: r.arrivedNoReservation,
      noBalance: r.arrivedNoBalance,
      turma: turmaFor(r.pet, today, shopRules),
      weightKg: r.pet.weightKg,
      size: r.pet.size,
      roomKey: r.roomKey,
    });

    // A coluna sai da entrada/saída gravadas; quem a Agenda avançou de status sem registrar
    // entrada segue o status (nunca fica em "A caminho").
    // Pagar no caixa conclui o atendimento, mas não é sair: com entrada e sem saída, segue na casa.
    const done = (r: (typeof rows)[number]) =>
      !!r.departedAt || (r.status === 'concluido' && !r.arrivedAt);
    const waiting = rows.filter((r) => !r.arrivedAt && !done(r) && !IN_SERVICE.includes(r.status));
    const insideRows = rows.filter((r) => !done(r) && (r.arrivedAt || IN_SERVICE.includes(r.status)));
    const stamp = (r: (typeof rows)[number]) => (r.departedAt ?? r.startsAt).getTime();
    const departedRows = rows.filter(done).sort((a, b) => stamp(b) - stamp(a));
    const vaga = (p: HojePet) => p.line !== 'banho';
    const [arrivals, inside, departed] = await Promise.all([
      Promise.all(waiting.map(toPet)),
      Promise.all(insideRows.map(toPet)),
      Promise.all(departedRows.map(toPet)),
    ]);
    const isReady = (id: string) =>
      insideRows.some((r) => r.id === id && (r.readyAt || r.status === 'pronto'));
    const present = inside.filter((p) => !isReady(p.appointmentId));
    const ready = inside.filter((p) => isReady(p.appointmentId));

    const everyone = [...arrivals, ...inside];
    const expired = everyone.filter((p) => p.vaccine.state === 'vencida');
    const soon = everyone.filter((p) => p.vaccine.state === 'vence_em_breve');
    const worst = expired[0] ?? null;
    const arrivedTimes = rows
      .filter((r) => r.arrivedAt)
      .sort((a, b) => a.arrivedAt!.getTime() - b.arrivedAt!.getTime());
    const occupancy = await this.capacity.occupancy(shopId, today, 8);
    // Banho: atendimentos ativos de serviço feito pela equipe de banho, por dia local.
    const nextFrom = new Date(to.getTime());
    const baths = await this.prisma.appointment.findMany({
      where: {
        shopId,
        startsAt: { gte: nextFrom, lt: new Date(nextFrom.getTime() + 7 * DAY_MS) },
        status: { notIn: ['cancelado', 'faltou'] },
        service: { performerRole: 'banho' },
      },
      select: { startsAt: true },
    });
    const bathsByDay = new Map<string, number>();
    for (const b of baths) {
      const d = localDay(b.startsAt, this.tz);
      bathsByDay.set(d, (bathsByDay.get(d) ?? 0) + 1);
    }
    // Serviços que a loja oferece: sem produto ativo, o desenho mostra os três.
    const offeredProducts = await this.prisma.product.findMany({
      where: { shopId, active: true, category: 'servico' },
      select: { serviceLine: true, occupiesSlot: true, performerRole: true },
    });
    const tipos = await this.prisma.shop.findUnique({ where: { id: shopId }, select: { businessTypes: true } });
    const presta = servicosDaLoja(tipos?.businessTypes);
    const doCatalogo: HojeNextDay['services'] =
      offeredProducts.length === 0
        ? ['creche', 'hotel', 'banho']
        : [
            ...(offeredProducts.some((p) => p.occupiesSlot && p.serviceLine === 'creche') ? (['creche'] as const) : []),
            ...(offeredProducts.some((p) => p.occupiesSlot && p.serviceLine === 'hospedagem') ? (['hotel'] as const) : []),
            ...(offeredProducts.some((p) => p.performerRole === 'banho') ? (['banho'] as const) : []),
          ];
    // Só o que o tipo da loja liga: desligado não vira card.
    const offered = doCatalogo.filter((s) => presta[s]);
    const nextDays: HojeNextDay[] = occupancy.slice(1).map((o) => ({
      day: o.day,
      daycare: o.daycare,
      boarding: o.boarding,
      closed: o.daycare.limit === 0,
      baths: bathsByDay.get(o.day) ?? 0,
      services: offered,
    }));
    const renew = await this.vaccinesToRenew(shopId, today);
    const last = arrivedTimes.at(-1);
    // Os lugares de Hoje e da Agenda saem da mesma conta (inclui quem pagou e ainda está na casa).
    const turmas = await this.turmas.day(shopId, today);
    // Quantidade e nomes saem da mesma lista (quem usa o transporte no dia, mesmo já tendo saído);
    // a capacidade só dá o total de lugares.
    const occ = occupancy[0]!;
    const rides = [...new Set(rows.filter((r) => r.withTransport).map((r) => r.pet.name))];
    const van =
      rides.length > 0
        ? { pets: rides.length, seats: occ.transport.limit, names: rides.slice(0, 4) }
        : null;

    return {
      today,
      now: now.toISOString(),
      inside: inside.filter(vaga).length,
      firstArrival: arrivedTimes[0] ? hhmmOf(arrivedTimes[0].arrivedAt!, this.tz) : null,
      lastArrival: last ? { petName: last.pet.name, time: hhmmOf(last.arrivedAt!, this.tz) } : null,
      expected: arrivals.filter(vaga).length,
      nextExpected: arrivals[0] ? { petName: arrivals[0].petName, time: arrivals[0].time } : null,
      slots: turmas.daycare,
      vaccineProblems: {
        total: expired.length + soon.length,
        expired: expired.length,
        soon: soon.length,
      },
      alert: worst
        ? {
            petId: worst.petId,
            petName: worst.petName,
            title: `${worst.petName} está com a ${expiredText(worst.vaccine).replace(/^./, (c) => c.toLowerCase())}`,
            text: `Ele chega às ${worst.time}. Na entrada, confira a carteira nova ou registre o motivo para receber.`,
          }
        : null,
      arrivals,
      present,
      ready,
      departed,
      left: departed.filter(vaga).length,
      boardingSlots: presta.hotel ? { used: turmas.hotel.used, limit: turmas.hotel.limit } : { used: turmas.hotel.used, limit: null },
      nextDays,
      vaccinesToRenew: renew,
      turmas,
      planta: await this.planta.config(shopId),
      isToday,
      van,
    };
  }

  /** Pets da casa com vacina vencida ou que vence em breve (carteira real, sem estimativa). */
  private async vaccinesToRenew(
    shopId: string,
    today: string,
  ): Promise<Hoje['vaccinesToRenew']> {
    const pets = await this.prisma.pet.findMany({
      where: { client: { shopId } },
      select: {
        id: true,
        name: true,
        species: true,
        breed: true,
        client: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    const status = await this.vaccines(
      shopId,
      pets.map((p) => p.id),
      today,
    );
    const due = pets
      .map((p) => ({ pet: p, s: status.get(p.id)! }))
      .filter(({ s }) => s.state === 'vencida' || s.state === 'vence_em_breve')
      // Vencidas primeiro (a mais vencida antes), depois as mais próximas de vencer.
      .sort((a, b) => (a.s.state === b.s.state ? (a.s.days ?? 0) - (b.s.days ?? 0) : a.s.state === 'vencida' ? -1 : 1));
    const items = due.map(({ pet: p, s }) => {
      const d = s.dueDay ? `${s.dueDay.slice(8, 10)}/${s.dueDay.slice(5, 7)}` : '';
      const what = s.vaccine ?? 'Vacina';
      return {
        petId: p.id,
        name: p.name,
        tutorName: p.client.name,
        species: p.species,
        breed: p.breed,
        state: s.state as 'vencida' | 'vence_em_breve',
        vaccine: s.vaccine,
        dueDay: s.dueDay,
        days: s.days,
        text: s.state === 'vencida' ? `${what} venceu em ${d}` : `${what} vence em ${d}`,
      };
    });
    return { total: due.length, names: due.slice(0, 3).map((x) => x.pet.name), items };
  }

  /** Hora digitada não pode ser depois de agora: a mensagem diz que horas são e o que fazer. */
  private notFuture(at: Date, now: Date): void {
    if (at.getTime() > now.getTime() + 60_000) {
      const h = hhmmOf(now, this.tz);
      throw validation(`Essa hora ainda não chegou (agora são ${h}). Informe uma hora até ${h}.`);
    }
  }

  /** Pronto para sair: só quem está na casa e ainda não saiu. */
  async ready(
    shopId: string,
    body: { appointmentId: string; time?: string | undefined },
  ): Promise<{ appointmentId: string }> {
    const now = this.clock.now();
    const { from } = this.dayRange(now);
    const a = await this.prisma.appointment.findFirst({
      where: { id: body.appointmentId, shopId },
      select: STEP_SELECT,
    });
    if (!a) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Atendimento não encontrado');
    const arrivedAt = arrivalOf(a);
    if (!arrivedAt) throw validation('Este pet ainda não deu entrada');
    if (a.departedAt) throw validation('A saída deste pet já foi registrada');
    if (a.readyAt) throw validation('Este pet já está marcado como pronto para sair');
    const readyAt = body.time ? atLocalTime(from, body.time) : now;
    this.notFuture(readyAt, now);
    if (readyAt < arrivedAt) throw validation('A hora não pode ser antes da entrada');
    // Condicional no estado lido: dois atendentes ao mesmo tempo não se atropelam.
    const { count } = await this.prisma.appointment.updateMany({
      // Também o status e a entrada lidos: se alguém desfez a entrada no meio, não casa (409).
      where: {
        id: a.id,
        shopId,
        readyAt: null,
        departedAt: null,
        arrivedAt: a.arrivedAt,
        status: a.status,
      },
      data: { readyAt, arrivedAt },
    });
    if (count !== 1) throw changed();
    return { appointmentId: a.id };
  }

  /**
   * Desfaz o último passo. Cada passo só volta se o seguinte já foi desfeito (saída, depois
   * pronto, depois entrada). Desfazer a entrada devolve a diária do pacote.
   */
  async undo(
    shopId: string,
    appointmentId: string,
    step: DayStep,
  ): Promise<{ appointmentId: string }> {
    const a = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, shopId },
      select: STEP_SELECT,
    });
    if (!a) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Atendimento não encontrado');
    if (step === 'saida') {
      if (!a.departedAt) throw validation('Este pet não tem saída para desfazer');
      const { count } = await this.prisma.appointment.updateMany({
        where: { id: a.id, shopId, departedAt: { not: null } },
        data: {
          status: 'em_atendimento',
          departedAt: null,
          departedByKind: null,
          departedByName: null,
          departedByDoc: null,
          departurePhoneOk: false,
          departureLoggedBy: null,
        },
      });
      if (count !== 1) throw changed();
    } else if (step === 'pronto') {
      if (a.departedAt) throw validation('Desfaça a saída antes');
      if (!a.readyAt && a.status !== 'pronto')
        throw validation('Este pet não está marcado como pronto');
      const { count } = await this.prisma.appointment.updateMany({
        where: {
          id: a.id,
          shopId,
          departedAt: null,
          OR: [{ readyAt: { not: null } }, { status: 'pronto' }],
        },
        data: { readyAt: null },
      });
      if (count !== 1) throw changed();
      // Se a Agenda marcou "pronto", o status volta junto; senão o pet seguiria na coluna.
      await this.prisma.appointment.updateMany({
        where: { id: a.id, shopId, status: 'pronto', departedAt: null },
        data: { status: 'em_atendimento' },
      });
    } else {
      if (a.departedAt || a.readyAt) throw validation('Desfaça a saída e o pronto antes');
      if (!arrivalOf(a)) throw validation('Este pet não tem entrada para desfazer');
      if (a.arrivedAt && a.arrivedAt < this.dayRange(this.clock.now()).from)
        throw validation(
          'A entrada é de um dia anterior e não se desfaz aqui. Registre a saída ou ajuste na Agenda',
        );
      await this.prisma.$transaction(async (tx) => {
        // Primeiro o estado, condicionado ao que foi lido; só então a diária volta ao pacote.
        const { count } = await tx.appointment.updateMany({
          where: { id: a.id, shopId, readyAt: null, departedAt: null, status: { in: IN_SERVICE } },
          data: {
            status: 'agendado',
            arrivedAt: null,
            arrivedByKind: null,
            arrivedByName: null,
            arrivalNote: '',
            belongings: '',
            vaccineOverride: null,
            roomKey: null,
          },
        });
        if (count !== 1) throw changed();
        await this.packages.releaseForAppointment(tx, shopId, a.id);
      });
    }
    return { appointmentId: a.id };
  }

  /** Data do termo assinado do pet (null apaga). */
  async setTerm(
    shopId: string,
    petId: string,
    signedOn: string | null,
  ): Promise<{ petId: string }> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { id: true },
    });
    if (!pet) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Pet não encontrado');
    await this.prisma.pet.update({
      where: { id: pet.id },
      data: { termSignedOn: signedOn ? new Date(`${signedOn}T00:00:00.000Z`) : null },
    });
    return { petId: pet.id };
  }

  /** Busca do balcão: pet ou tutor, com a situação de hoje. */
  async search(shopId: string, q: string): Promise<HojeSearchHit[]> {
    const term = q.trim();
    if (term.length < 2) return [];
    const { from, to } = this.dayRange(this.clock.now());
    // A busca ignora acento ("pacoca" acha "Paçoca"): compara aqui, não no banco.
    const wanted = fold(term);
    const all = await this.prisma.pet.findMany({
      where: { client: { shopId } },
      select: { id: true, name: true, breed: true, client: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    const pets = all
      .filter((p) => fold(p.name).includes(wanted) || fold(p.client.name).includes(wanted))
      .slice(0, 20);
    const today = await this.prisma.appointment.findMany({
      where: {
        ...this.onTheDay(shopId, from, to),
        petId: { in: pets.map((p) => p.id) },
      },
      select: { id: true, petId: true, startsAt: true, arrivedAt: true, departedAt: true },
    });
    return pets.map((p) => {
      const mine = today.filter((t) => t.petId === p.id);
      // Quem já entrou e não saiu vale mais que uma reserva futura do mesmo pet.
      const a =
        mine.find((t) => t.arrivedAt && !t.departedAt) ??
        mine.find((t) => t.startsAt >= from && t.startsAt < to) ??
        mine[0];
      const state: HojeSearchHit['state'] = !a
        ? 'sem_reserva'
        : a.departedAt
          ? 'saiu'
          : a.arrivedAt
            ? 'na_creche'
            : 'esperado';
      return {
        petId: p.id,
        petName: p.name,
        breed: p.breed,
        tutorName: p.client.name,
        appointmentId: a?.id ?? null,
        state,
      };
    });
  }

  private async people(
    shopId: string,
    clientId: string,
    tutorName: string,
    authorizedLabel: string,
  ): Promise<PersonOption[]> {
    const auth = await this.prisma.authorizedPerson.findMany({
      where: { shopId, clientId },
      orderBy: { name: 'asc' },
      select: { name: true },
    });
    return [
      { kind: 'tutor', name: tutorName, label: 'Tutor' },
      ...auth.map((a) => ({ kind: 'autorizado' as const, name: a.name, label: authorizedLabel })),
    ];
  }

  async entryPrep(shopId: string, petId: string, appointmentId?: string): Promise<EntryPrep> {
    const now = this.clock.now();
    const { today, from, to } = this.dayRange(now);
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: {
        id: true,
        name: true,
        breed: true,
        sex: true,
        birthDate: true,
        size: true,
        clientId: true,
        client: { select: { name: true, phone: true } },
      },
    });
    if (!pet) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Pet não encontrado');
    // A reserva de hoje ainda sem entrada vem primeiro; só depois a visita de hoje já com entrada
    // (a entrada responde que já foi registrada). Visita de outro dia nunca vale como a de hoje.
    const base = {
      shopId,
      petId,
      status: { notIn: ['cancelado' as const, 'faltou' as const] },
      service: ON_BOARD,
    };
    const pick = { id: true, service: { select: { serviceLine: true, occupiesSlot: true } } } as const;
    // A etiqueta tocada manda o atendimento (o pet pode ter banho e creche no mesmo dia); sem ele,
    // creche e hotel vêm antes do banho.
    const chosen = appointmentId
      ? await this.prisma.appointment.findFirst({
          where: { ...base, id: appointmentId, startsAt: { gte: from, lt: to } },
          select: pick,
        })
      : null;
    const todays = chosen
      ? []
      : await this.prisma.appointment.findMany({
          where: { ...base, startsAt: { gte: from, lt: to }, arrivedAt: null },
          select: { ...pick, startsAt: true },
          orderBy: { startsAt: 'asc' },
        });
    const appt =
      chosen ??
      todays.find((a) => a.service.occupiesSlot) ??
      todays[0] ??
      (await this.prisma.appointment.findFirst({
        where: { ...base, arrivedAt: { gte: from, lt: to } },
        select: pick,
        orderBy: { arrivedAt: 'desc' },
      }));
    const vac = (await this.vaccines(shopId, [petId], today)).get(petId)!;
    const bal = await this.packages.petBalance(shopId, petId);
    const first = bal?.purchases[0] ?? null;
    let purchaseLabel: string | null = null;
    if (first) {
      const p = await this.prisma.packagePurchase.findUnique({
        where: { id: first.id },
        select: { daysBought: true, purchasedAt: true, service: { select: { name: true } } },
      });
      purchaseLabel = p
        ? `${p.service.name}${p.daysBought ? ` · ${p.daysBought} diárias` : ''}`
        : null;
    }
    const occ = (await this.capacity.occupancy(shopId, today, 1))[0]!;
    const noBalance = await this.hasNoBalance(shopId, petId);
    // PET-273 (02d): só leitura, para o texto do desenho; nada é cobrado nem baixado aqui.
    let lastPackTotal: number | null = null;
    let dailyPrice: number | null = null;
    if (noBalance) {
      const last = await this.prisma.packagePurchase.findFirst({
        where: { shopId, petId, kind: 'pacote' },
        orderBy: { purchasedAt: 'desc' },
        select: { daysBought: true },
      });
      lastPackTotal = last?.daysBought ?? null;
    }
    if (noBalance || !appt) {
      const daily = await this.prisma.product.findFirst({
        where: { shopId, active: true, serviceLine: 'creche', billingType: 'diaria', category: 'servico' },
        orderBy: { createdAt: 'asc' },
        select: { price: true },
      });
      dailyPrice = daily?.price ?? null;
    }
    const sexo = pet.sex === 'macho' ? 'macho' : pet.sex === 'femea' ? 'fêmea' : '';
    const porte = pet.size ? ` · porte ${pet.size === 'medio' ? 'médio' : pet.size}` : '';
    const summary =
      [pet.breed || 'Sem raça informada', sexo, ageText(pet.birthDate, today)]
        .filter(Boolean)
        .join(', ') + porte;
    return {
      petId,
      appointmentId: appt?.id ?? null,
      lastPackTotal,
      dailyPrice,
      pet: {
        name: pet.name,
        breed: pet.breed,
        summary,
        line: appt ? lineOfService(appt.service) : 'creche',
        tutorName: pet.client.name,
        tutorPhone: pet.client.phone,
      },
      vaccine: vac,
      reserved: !!appt,
      noBalance,
      slots: occ.daycare,
      plan: await this.packages.dayPlan(this.prisma, shopId, petId, now),
      balance:
        bal && bal.available > 0
          ? {
              // Mensal não tem saldo de diárias.
              available: Number.isFinite(bal.available) ? bal.available : null,
              label: await this.balanceLabel(shopId, petId),
              purchaseLabel,
            }
          : null,
      bringers: await this.people(
        shopId,
        pet.clientId,
        pet.client.name,
        'Autorizado a levar e buscar',
      ),
      suggestedTime: hhmmOf(now, this.tz),
      blockExpiredVaccine: (await this.rules.get(shopId)).blockExpiredVaccine,
    };
  }

  /**
   * PET-181 (02d): o pet já teve pacote e hoje não resta diária em nenhum (usado ou vencido).
   * Quem nunca comprou pacote é avulso e não gera o aviso.
   */
  private async hasNoBalance(shopId: string, petId: string): Promise<boolean> {
    const bal = await this.packages.petBalance(shopId, petId);
    if (bal && bal.available > 0) return false;
    return (await this.prisma.packagePurchase.count({ where: { shopId, petId } })) > 0;
  }

  /** Registra a entrada: confere vacina, vaga e saldo; baixa o pacote na hora (uma vez só). */
  async entry(shopId: string, _userId: string, body: EntryBody): Promise<EntryResult> {
    const now = this.clock.now();
    const { today, from, to } = this.dayRange(now);
    const pet = await this.prisma.pet.findFirst({
      where: { id: body.petId, client: { shopId } },
      select: { id: true, clientId: true },
    });
    if (!pet) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Pet não encontrado');
    const vac = (await this.vaccines(shopId, [pet.id], today)).get(pet.id)!;

    let override: string | null = null;
    if (vac.state === 'vencida') {
      if (!body.vaccine)
        throw new AppError(
          409,
          ERROR_CODES.VALIDATION_ERROR,
          'Vacina vencida: escolha o que fazer antes de registrar a entrada',
        );
      // A carteira ainda está vencida no sistema: "conferida" não libera sozinha, vale como entrar.
      const receives = body.vaccine.action !== 'nao_receber';
      if (receives && (await this.rules.get(shopId)).blockExpiredVaccine)
        throw new AppError(
          409,
          ERROR_CODES.VALIDATION_ERROR,
          'Esta creche não recebe pet com vacina vencida. Atualize a carteira ou escolha não receber hoje',
        );
      if (receives && !body.vaccine.reason)
        throw validation('Anote o motivo para receber com a vacina vencida');
      if (receives) override = body.vaccine.reason;
    }

    const arrivedAt = body.time ? atLocalTime(from, body.time) : now;
    this.notFuture(arrivedAt, now);
    const noBalance = await this.hasNoBalance(shopId, pet.id);
    let noReservation = false;

    return this.prisma.$transaction(async (tx) => {
      let appt = body.appointmentId
        ? await tx.appointment.findFirst({
            where: {
              id: body.appointmentId,
              shopId,
              petId: pet.id,
              // Reserva de outro dia não recebe entrada de hoje (nem baixa pacote nem vaga).
              startsAt: { gte: from, lt: to },
            },
            select: { id: true, arrivedAt: true },
          })
        : await tx.appointment.findFirst({
            where: {
              shopId,
              petId: pet.id,
              startsAt: { gte: from, lt: to },
              status: { notIn: ['cancelado', 'faltou'] },
              service: { occupiesSlot: true },
              arrivedAt: null,
            },
            select: { id: true, arrivedAt: true },
          });
      if (body.appointmentId && !appt)
        throw new AppError(
          409,
          ERROR_CODES.INVALID_STATUS,
          'Esta reserva não é de hoje. A entrada só vale para as reservas do dia',
        );
      if (appt?.arrivedAt)
        throw new AppError(
          409,
          ERROR_CODES.VALIDATION_ERROR,
          'A entrada deste pet já foi registrada hoje',
        );

      // Não receber hoje: a vaga volta e o pacote não baixa.
      if (vac.state === 'vencida' && body.vaccine?.action === 'nao_receber') {
        if (appt)
          await tx.appointment.update({
            where: { id: appt.id },
            data: {
              status: 'cancelado',
              arrivalNote: `Não recebido: ${expiredText(vac)}`.slice(0, 200),
            },
          });
        return {
          appointmentId: appt?.id ?? '',
          balanceBefore: null,
          balanceAfter: null,
          received: false,
        };
      }

      if (!appt) {
        // Visita sem reserva: cria a diária de hoje se houver vaga (senão o 409 da capacidade barra).
        const service = await tx.product.findFirst({
          where: {
            shopId,
            active: true,
            category: 'servico',
            occupiesSlot: true,
            serviceLine: 'creche',
            billingType: 'diaria',
          },
          select: {
            id: true,
            price: true,
            serviceLine: true,
            occupiesSlot: true,
            durationMinutes: true,
          },
        });
        if (!service)
          throw validation(
            'Cadastre o serviço de diária da creche antes de receber visitas sem reserva',
          );
        const endsAt = new Date(arrivedAt.getTime() + (service.durationMinutes ?? 540) * 60_000);
        await this.capacity.reserve(
          tx,
          shopId,
          {
            serviceId: service.id,
            petId: pet.id,
            serviceLine: service.serviceLine,
            occupiesSlot: service.occupiesSlot,
            withTransport: false,
            startsAt: arrivedAt,
            endsAt,
          },
          { allow: false, confirmed: false },
        );
        noReservation = true;
        const planCoverage = await this.packages.coverDay(tx, shopId, pet.id, arrivedAt);
        appt = await tx.appointment.create({
          data: {
            planCoverage,
            shopId,
            clientId: pet.clientId,
            petId: pet.id,
            serviceId: service.id,
            startsAt: arrivedAt,
            endsAt,
            price: service.price,
            source: 'balcao',
            status: 'agendado',
          },
          select: { id: true, arrivedAt: true },
        });
      }

      // Reserva feita como avulsa: se um dia da semana voltou (falta ou cancelamento), entra no plano.
      const avulsa = await tx.appointment.findFirst({
        where: { id: appt.id, shopId, planCoverage: false },
        select: { id: true },
      });
      if (avulsa) {
        const planCoverage = await this.packages.coverDay(tx, shopId, pet.id, arrivedAt, appt.id);
        await tx.appointment.update({ where: { id: appt.id }, data: { planCoverage } });
      }

      const before = (await this.packages.petBalance(shopId, pet.id))?.available ?? 0;
      let after: number | null = null;
      if (body.billing === 'pacote') {
        const use = await this.packages.useForAppointment(tx, shopId, {
          id: appt.id,
          petId: pet.id,
          startsAt: arrivedAt,
        });
        after = use.purchaseId ? use.remaining : before;
      }
      // Condicional: dois cliques ou duas pessoas não dão entrada duas vezes.
      const marked = await tx.appointment.updateMany({
        where: {
          id: appt.id,
          shopId,
          arrivedAt: null,
          status: { in: ['agendado', 'confirmado'] },
        },
        data: {
          status: 'em_atendimento',
          arrivedAt,
          arrivedByKind: body.bringer.kind,
          arrivedByName: body.bringer.name,
          arrivalNote: body.note,
          belongings: body.belongings,
          vaccineOverride: override,
          arrivedNoReservation: noReservation,
          arrivedNoBalance: noBalance,
        },
      });
      if (marked.count !== 1) throw changed();
      return { appointmentId: appt.id, balanceBefore: before, balanceAfter: after, received: true };
    });
  }

  async exitPrep(shopId: string, appointmentId: string): Promise<ExitPrep> {
    const now = this.clock.now();
    const a = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, shopId },
      select: {
        id: true,
        arrivedAt: true,
        status: true,
        startsAt: true,
        arrivedByName: true,
        departedAt: true,
        pet: {
          select: {
            name: true,
            breed: true,
            clientId: true,
            client: { select: { name: true, phone: true } },
          },
        },
      },
    });
    if (!a) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Atendimento não encontrado');
    // Quem a Agenda avançou de status sem entrada gravada vale pela hora marcada (como na saída).
    const arrivedAt = arrivalOf(a);
    if (!arrivedAt) throw validation('Este pet ainda não deu entrada');
    if (a.departedAt) throw validation('A saída deste pet já foi registrada');
    return {
      appointmentId: a.id,
      pet: {
        name: a.pet.name,
        breed: a.pet.breed,
        tutorName: a.pet.client.name,
        tutorPhone: a.pet.client.phone,
      },
      arrivedAt: hhmmOf(arrivedAt, this.tz),
      arrivedBy: a.arrivedByName ?? '',
      stayedMinutes: Math.max(0, Math.round((now.getTime() - arrivedAt.getTime()) / 60_000)),
      pickups: await this.people(shopId, a.pet.clientId, a.pet.client.name, 'Autorizada a buscar'),
      suggestedTime: hhmmOf(now, this.tz),
    };
  }

  async exit(shopId: string, userId: string, body: ExitBody): Promise<{ appointmentId: string }> {
    const now = this.clock.now();
    const { from } = this.dayRange(now);
    const a = await this.prisma.appointment.findFirst({
      where: { id: body.appointmentId, shopId },
      select: STEP_SELECT,
    });
    if (!a) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Atendimento não encontrado');
    const arrivedAt = arrivalOf(a);
    if (!arrivedAt) throw validation('Este pet ainda não deu entrada');
    if (a.departedAt) throw validation('A saída deste pet já foi registrada');
    const departedAt = body.time ? atLocalTime(from, body.time) : now;
    this.notFuture(departedAt, now);
    if (departedAt < arrivedAt) throw validation('A saída não pode ser antes da entrada');
    const { count } = await this.prisma.appointment.updateMany({
      where: { id: a.id, shopId, departedAt: null, status: { in: [...IN_SERVICE, 'concluido'] } },
      data: {
        arrivedAt,
        status: 'concluido',
        departedAt,
        departedByKind: body.pickup.kind,
        departedByName: body.pickup.name,
        departedByDoc: body.pickup.doc ?? null,
        departurePhoneOk: body.phoneConfirmed,
        departureLoggedBy: userId,
      },
    });
    if (count !== 1) throw changed();
    return { appointmentId: a.id };
  }
}

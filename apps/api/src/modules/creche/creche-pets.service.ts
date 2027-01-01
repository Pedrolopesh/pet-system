import { Inject, Injectable } from '@nestjs/common';
import {
  type authorizedSchema,
  type FichaVaccine,
  type FichaVisit,
  type petEditSchema,
  type PetFicha,
  type PetFilter,
  type PetList,
  type PetListItem,
  type petPickupSchema,
  type petsQuerySchema,
  type VaccineStatus,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { Clock } from '../../common/clock.js';
import { fold } from '../../common/fold.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { byExpiry, isActive, remainingOf } from '../packages/package-rules.js';
import { ageText, hhmmOf, vaccineStatus } from './creche.rules.js';

type Query = z.output<typeof petsQuerySchema>;
type AuthorizedBody = z.output<typeof authorizedSchema>;

const PAGE_SIZE = 10;
const LOW_BALANCE = 2;

/** "dd/mm" a partir de AAAA-MM-DD. */
const dm = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const phoneText = (p: string): string =>
  p.length === 11
    ? `(${p.slice(0, 2)}) ${p.slice(2, 7)}-${p.slice(7)}`
    : p.length === 10
      ? `(${p.slice(0, 2)}) ${p.slice(2, 6)}-${p.slice(6)}`
      : p;

@Injectable()
export class CrechePetsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private get tz(): string {
    return this.env.SHOP_TIMEZONE;
  }

  async list(shopId: string, query: Query): Promise<PetList> {
    const now = this.clock.now();
    const today = localDay(now, this.tz);
    const [pets, vaccines, purchases, visits, tutors] = await Promise.all([
      this.prisma.pet.findMany({
        where: { client: { shopId } },
        select: {
          id: true,
          name: true,
          breed: true,
          species: true,
          birthDate: true,
          client: { select: { name: true, phone: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.vaccination.findMany({
        where: { shopId },
        select: { petId: true, vaccine: true, appliedAt: true, nextDoseAt: true },
      }),
      this.prisma.packagePurchase.findMany({
        where: { shopId },
        select: {
          petId: true,
          kind: true,
          daysBought: true,
          daysUsed: true,
          expiresAt: true,
          purchasedAt: true,
        },
      }),
      this.prisma.appointment.groupBy({
        by: ['petId'],
        where: { shopId, OR: [{ arrivedAt: { not: null } }, { status: 'concluido' }] },
        _max: { startsAt: true },
      }),
      this.prisma.client.count({ where: { shopId } }),
    ]);
    const vacBy = new Map<string, typeof vaccines>();
    for (const v of vaccines) vacBy.set(v.petId, [...(vacBy.get(v.petId) ?? []), v]);
    const purBy = new Map<string, typeof purchases>();
    for (const p of purchases.filter((x) => isActive(x, now)))
      purBy.set(p.petId, [...(purBy.get(p.petId) ?? []), p]);
    const lastBy = new Map(visits.map((v) => [v.petId, v._max.startsAt]));

    type Row = PetListItem & { left: number | null };
    const rows: Row[] = pets.map((p) => {
      const mine = byExpiry(purBy.get(p.id) ?? []);
      const first = mine[0];
      const left = mine.length ? mine.reduce((s, x) => s + remainingOf(x), 0) : null;
      const label = !first
        ? null
        : first.kind === 'mensal'
          ? // O mensal não tem número de diárias: mostra a validade, sem inventar saldo.
            first.expiresAt
            ? `Mensal · vale até ${dm(first.expiresAt.toISOString().slice(0, 10))}`
            : 'Mensal'
          : `${first.daysBought} diárias · saldo ${left}`;
      const last = lastBy.get(p.id);
      return {
        petId: p.id,
        name: p.name,
        breed: p.breed,
        species: p.species,
        ageText: ageText(p.birthDate, today),
        tutorName: p.client.name,
        tutorPhone: phoneText(p.client.phone),
        packageLabel: label,
        vaccine: vaccineStatus(vacBy.get(p.id) ?? [], today),
        lastVisit: last ? localDay(last, this.tz) : null,
        left: first?.kind === 'mensal' ? null : left,
      };
    });

    const is: Record<PetFilter, (r: Row) => boolean> = {
      todos: () => true,
      vacina_vencida: (r) => r.vaccine.state === 'vencida',
      vacina_30: (r) =>
        r.vaccine.state === 'vence_em_breve' ||
        (r.vaccine.days !== null && r.vaccine.days >= 0 && r.vaccine.days <= 30),
      vacina_em_dia: (r) => r.vaccine.state === 'em_dia',
      vacina_sem_registro: (r) => r.vaccine.state === 'sem_registro',
      saldo_acabando: (r) => r.left !== null && r.left <= LOW_BALANCE,
      sem_pacote: (r) => r.packageLabel === null,
    };
    const term = fold(query.q);
    const digits = term.replace(/\D/g, '');
    const matches = (r: Row, p: (typeof pets)[number]): boolean =>
      !term ||
      fold(r.name).includes(term) ||
      fold(r.tutorName).includes(term) ||
      (digits.length >= 3 && p.client.phone.includes(digits));
    const base = rows.filter((r, i) => matches(r, pets[i]!));
    const counts = Object.fromEntries(
      (Object.keys(is) as PetFilter[]).map((f) => [f, base.filter(is[f]).length]),
    ) as Record<PetFilter, number>;
    const filtered = base.filter(is[query.filter]);
    const start = (query.page - 1) * PAGE_SIZE;
    return {
      today,
      now: now.toISOString(),
      allPets: pets.length,
      tutors,
      page: query.page,
      pageSize: PAGE_SIZE,
      total: filtered.length,
      counts,
      items: filtered.slice(start, start + PAGE_SIZE).map((r) => ({
        petId: r.petId,
        name: r.name,
        breed: r.breed,
        species: r.species,
        ageText: r.ageText,
        tutorName: r.tutorName,
        tutorPhone: r.tutorPhone,
        packageLabel: r.packageLabel,
        vaccine: r.vaccine,
        lastVisit: r.lastVisit,
      })),
    };
  }

  async ficha(shopId: string, petId: string): Promise<PetFicha> {
    const now = this.clock.now();
    const today = localDay(now, this.tz);
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      include: { client: true },
    });
    if (!pet) throw notFound('Pet');
    const [vaccines, authorized, purchases, visits] = await Promise.all([
      this.prisma.vaccination.findMany({
        where: { shopId, petId },
        orderBy: [{ vaccine: 'asc' }, { appliedAt: 'desc' }],
      }),
      this.prisma.authorizedPerson.findMany({
        where: { shopId, clientId: pet.clientId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.packagePurchase.findMany({
        where: { shopId, petId },
        include: { service: { select: { name: true } } },
      }),
      this.prisma.appointment.findMany({
        where: {
          shopId,
          petId,
          OR: [{ arrivedAt: { not: null } }, { status: 'concluido' }],
        },
        select: {
          startsAt: true,
          arrivedAt: true,
          arrivedByName: true,
          departedAt: true,
          departedByName: true,
        },
        orderBy: { startsAt: 'desc' },
        take: 40,
      }),
    ]);

    // A carteira mostra a dose mais recente de cada vacina.
    const latest = new Map<string, (typeof vaccines)[number]>();
    for (const v of vaccines) {
      const k = v.vaccine.trim().toLowerCase();
      const cur = latest.get(k);
      if (!cur || v.appliedAt > cur.appliedAt) latest.set(k, v);
    }
    const rows: FichaVaccine[] = [...latest.values()].map((v) => {
      const s: VaccineStatus = vaccineStatus([v], today);
      const label =
        s.state === 'vencida'
          ? `Vencida há ${-(s.days ?? 0)} ${-(s.days ?? 0) === 1 ? 'dia' : 'dias'}`
          : s.state === 'vence_em_breve'
            ? `Vence em ${s.days} ${s.days === 1 ? 'dia' : 'dias'}`
            : 'Em dia';
      return {
        id: v.id,
        vaccine: v.vaccine,
        appliedAt: v.appliedAt.toISOString().slice(0, 10),
        nextDoseAt: v.nextDoseAt?.toISOString().slice(0, 10) ?? null,
        state: s.state,
        label,
      };
    });

    const active = byExpiry(purchases.filter((p) => isActive(p, now)));
    const first = active[0];
    const pack: PetFicha['pack'] = first
      ? {
          name: first.service.name,
          left: first.kind === 'mensal' ? 0 : active.reduce((s, x) => s + remainingOf(x), 0),
          total: first.daysBought,
          expiresAt: first.expiresAt ? localDay(first.expiresAt, this.tz) : null,
          mensal: first.kind === 'mensal',
        }
      : null;

    const month = today.slice(0, 7);
    const fichaVisits: FichaVisit[] = visits.map((v) => ({
      day: localDay(v.arrivedAt ?? v.startsAt, this.tz),
      arrived: v.arrivedAt ? hhmmOf(v.arrivedAt, this.tz) : null,
      arrivedBy: v.arrivedByName,
      departed: v.departedAt ? hhmmOf(v.departedAt, this.tz) : null,
      departedBy: v.departedByName,
    }));
    const thisMonth = fichaVisits.filter((v) => v.day.startsWith(month)).length;
    const sexo = pet.sex === 'macho' ? 'macho' : pet.sex === 'femea' ? 'fêmea' : '';
    const castrado =
      pet.neutered === true ? (pet.sex === 'femea' ? ' · castrada' : ' · castrado') : '';
    const summary =
      [pet.breed || 'Sem raça informada', sexo, ageText(pet.birthDate, today)]
        .filter(Boolean)
        .join(', ') + castrado;

    const own = pet.pickupAddress?.trim() ? pet.pickupAddress.trim() : null;
    const tutorAddress = pet.client.pickupAddress.trim();
    return {
      petId: pet.id,
      name: pet.name,
      breed: pet.breed,
      species: pet.species,
      size: pet.size,
      summary,
      allergies: pet.allergies,
      vaccine: vaccineStatus(vaccines, today),
      tutor: {
        id: pet.client.id,
        name: pet.client.name,
        phone: phoneText(pet.client.phone),
        email: pet.client.email,
      },
      pickup: {
        own,
        tutor: tutorAddress,
        effective: own ?? tutorAddress,
        missing: !own && !tutorAddress,
      },
      authorized: authorized.map((a) => ({ id: a.id, name: a.name, phone: phoneText(a.phone) })),
      pack,
      vaccines: rows,
      visits: fichaVisits.slice(0, 10),
      visitsSummary: `${thisMonth} ${thisMonth === 1 ? 'visita' : 'visitas'} neste mês`,
    };
  }

  /**
   * Corrige pet e tutor pela ficha (PET-246). Só grava o que veio; pet de outra loja dá 404.
   * A conferência e a gravação vão na mesma transação e filtram pela loja.
   */
  async edit(shopId: string, petId: string, body: z.output<typeof petEditSchema>): Promise<PetFicha> {
    await this.prisma.$transaction(async (tx) => {
      const pet = await tx.pet.findFirst({
        where: { id: petId, client: { shopId } },
        select: { clientId: true },
      });
      if (!pet) throw notFound('Pet');
      const petData = {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.breed !== undefined ? { breed: body.breed } : {}),
        ...(body.species !== undefined ? { species: body.species } : {}),
        ...(body.size !== undefined ? { size: body.size } : {}),
      };
      const clientData = {
        ...(body.tutorName !== undefined ? { name: body.tutorName } : {}),
        ...(body.tutorPhone !== undefined ? { phone: body.tutorPhone } : {}),
      };
      if (Object.keys(petData).length) await tx.pet.update({ where: { id: petId }, data: petData });
      if (Object.keys(clientData).length)
        await tx.client.update({ where: { id: pet.clientId }, data: clientData });
    });
    return this.ficha(shopId, petId);
  }

  /** Troca o endereço de busca do pet (PET-193): vazio volta a herdar o do tutor. */
  async setPickup(shopId: string, petId: string, body: z.output<typeof petPickupSchema>): Promise<PetFicha> {
    const { count } = await this.prisma.pet.updateMany({
      where: { id: petId, client: { shopId } },
      data: { pickupAddress: body.pickupAddress || null },
    });
    if (count !== 1) throw notFound('Pet');
    return this.ficha(shopId, petId);
  }

  async addAuthorized(shopId: string, petId: string, body: AuthorizedBody): Promise<PetFicha> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { clientId: true },
    });
    if (!pet) throw notFound('Pet');
    await this.prisma.authorizedPerson.create({
      data: { shopId, clientId: pet.clientId, name: body.name, phone: body.phone },
    });
    return this.ficha(shopId, petId);
  }

  async removeAuthorized(shopId: string, petId: string, id: string): Promise<PetFicha> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { clientId: true },
    });
    if (!pet) throw notFound('Pet');
    const { count } = await this.prisma.authorizedPerson.deleteMany({
      where: { id, shopId, clientId: pet.clientId },
    });
    if (count !== 1) throw notFound('Pessoa autorizada');
    return this.ficha(shopId, petId);
  }
}

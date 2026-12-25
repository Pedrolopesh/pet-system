import { Inject, Injectable } from '@nestjs/common';
import {
  type BalanceUse,
  type ClientBalance,
  type DayPlan,
  ERROR_CODES,
  needsSingle,
  type PetBalance,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  byExpiry,
  isActive,
  remainingOf,
  weekBounds,
  weeklyCount,
} from './package-rules.js';

/** A semana de um mensal com limite: os dias já agendados pelo plano e o limite. */
export type WeekBooking = { from: string; days: Set<string>; limit: number };

/** Dia acima do limite do mensal que ninguém aceitou como diária avulsa. */
export const weeklyLimitError = (): AppError =>
  new AppError(
    409,
    ERROR_CODES.WEEKLY_LIMIT,
    'O plano já usou todos os dias desta semana. Esse dia só entra como diária avulsa.',
  );

/** A compra que vai ser gravada: o vencimento já vem calculado da venda. */
export type PurchaseDraft = {
  productId: string;
  kind: 'pacote' | 'mensal';
  daysBought: number | null;
  daysPerWeek: number | null;
  expiresAt: Date | null;
};

/**
 * Saldo de pacote e mensal de um pet (PET-44). A compra grava o vencimento e o limite do serviço;
 * a baixa acontece uma vez por atendimento concluído (appointment_id único no banco).
 */
@Injectable()
export class PackageBalanceService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Grava as compras de uma venda (uma por serviço de pacote ou mensal), todas do pet da venda. */
  async createForSale(
    tx: Prisma.TransactionClient,
    shopId: string,
    sale: { id: string; at: Date; clientId: string | null; petId: string | null },
    drafts: PurchaseDraft[],
  ): Promise<void> {
    if (!drafts.length) return;
    // A venda de pacote ou mensal sempre tem cliente e pet (a venda recusa sem eles).
    if (!sale.clientId || !sale.petId) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Venda de pacote sem cliente ou pet');
    }
    await tx.packagePurchase.createMany({
      data: drafts.map((d) => ({
        shopId,
        clientId: sale.clientId!,
        petId: sale.petId!,
        serviceId: d.productId,
        saleId: sale.id,
        kind: d.kind,
        daysBought: d.daysBought,
        daysPerWeek: d.daysPerWeek,
        purchasedAt: sale.at,
        expiresAt: d.expiresAt,
      })),
    });
  }

  /**
   * A semana de `startsAt` no mensal do pet (PET-76). null = sem contador: loja sem creche, pet sem
   * mensal com limite, ou a próxima diária dele sairia de outra compra.
   */
  async weekBooking(
    db: Prisma.TransactionClient | PrismaService,
    shopId: string,
    petId: string,
    startsAt: Date,
    ignoreId?: string,
  ): Promise<WeekBooking | null> {
    const shop = await db.shop.findUnique({
      where: { id: shopId },
      select: { businessTypes: true },
    });
    if (!shop?.businessTypes.includes('creche')) return null;
    const purchases = await db.packagePurchase.findMany({
      where: { shopId, petId },
      orderBy: { purchasedAt: 'asc' },
    });
    const purchase = byExpiry(purchases.filter((p) => isActive(p, startsAt)))[0];
    if (!purchase || purchase.kind !== 'mensal' || purchase.daysPerWeek === null) return null;
    const tz = this.env.SHOP_TIMEZONE;
    const { start, end } = weekBounds(startsAt, tz);
    const booked = await db.appointment.findMany({
      where: {
        shopId,
        petId,
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
        startsAt: { gte: new Date(start), lt: new Date(end) },
        // Falta e cancelamento devolvem o dia; a diária avulsa não gasta o plano.
        status: { notIn: ['cancelado', 'faltou'] },
        OR: [{ planCoverage: null }, { planCoverage: true }],
        service: { occupiesSlot: true, serviceLine: 'creche' },
      },
      select: { startsAt: true },
    });
    return {
      from: localDay(new Date(start), tz),
      days: new Set(booked.map((a) => localDay(a.startsAt, tz))),
      limit: purchase.daysPerWeek,
    };
  }

  /** O contador ("2 de 3 nesta semana") visto do dia de `startsAt`. */
  async dayPlan(
    db: Prisma.TransactionClient | PrismaService,
    shopId: string,
    petId: string,
    startsAt: Date,
    ignoreId?: string,
  ): Promise<DayPlan | null> {
    const week = await this.weekBooking(db, shopId, petId, startsAt, ignoreId);
    if (!week) return null;
    return {
      used: week.days.size,
      limit: week.limit,
      dayIncluded: week.days.has(localDay(startsAt, this.env.SHOP_TIMEZONE)),
    };
  }

  /**
   * Na transação que grava a reserva: decide se o dia entra pelo plano (true) ou como diária avulsa
   * (false). A trava por pet faz duas reservas ao mesmo tempo contarem uma depois da outra.
   */
  async coverDay(
    tx: Prisma.TransactionClient,
    shopId: string,
    petId: string,
    startsAt: Date,
    ignoreId?: string,
  ): Promise<boolean | null> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${shopId}), hashtext(${petId}))`;
    const plan = await this.dayPlan(tx, shopId, petId, startsAt, ignoreId);
    return plan ? !needsSingle(plan) : null;
  }

  /**
   * Baixa do atendimento concluído, dentro de uma transação. Nunca baixa duas vezes o mesmo
   * atendimento: a venda é travada por advisory lock e a baixa é condicional em `daysUsed`.
   */
  async useForAppointment(
    tx: Prisma.TransactionClient,
    shopId: string,
    a: { id: string; petId: string; startsAt: Date },
  ): Promise<BalanceUse> {
    // Trava por pet, uma vez só: o mesmo atendimento em duas transações (dois cliques, agenda e
    // caixa ao mesmo tempo) espera a outra terminar antes de conferir o saldo.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${shopId}), hashtext(${a.petId}))`;
    const purchases = await tx.packagePurchase.findMany({
      where: { shopId, petId: a.petId },
      orderBy: { purchasedAt: 'asc' },
    });
    if (!purchases.length) return noBalance();

    const now = this.clock.now();
    const active = byExpiry(purchases.filter((p) => isActive(p, now)));
    const purchase = active[0];
    if (!purchase) return noBalance();

    if (purchase.kind === 'mensal' && purchase.daysPerWeek !== null) {
      // Reservado como diária avulsa (PET-76): não gasta o plano, mesmo que um dia tenha voltado.
      const booked = await tx.appointment.findFirst({
        where: { id: a.id, shopId },
        select: { planCoverage: true },
      });
      if (booked?.planCoverage === false) return limitReached(purchase.id);
      const usages = await tx.packageUsage.findMany({
        where: { purchaseId: purchase.id },
        select: { usedAt: true, appointmentId: true },
      });
      const count = weeklyCount(usages, a.startsAt, this.env.SHOP_TIMEZONE, {
        appointmentId: a.id,
        usedAt: a.startsAt,
      });
      if (count > purchase.daysPerWeek) return limitReached(purchase.id);
    }

    // Uma diária só por atendimento: o appointment_id é único; se já existe, nada foi baixado.
    let used: boolean;
    try {
      await tx.packageUsage.create({
        data: { shopId, purchaseId: purchase.id, appointmentId: a.id, usedAt: a.startsAt },
      });
      used = true;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      used = false;
    }

    // Condicional em daysUsed: o pacote nunca passa do que foi comprado.
    if (purchase.daysBought !== null) {
      await tx.packagePurchase.updateMany({
        where: { id: purchase.id, daysUsed: { lt: purchase.daysBought } },
        data: { daysUsed: { increment: 1 } },
      });
    }
    // Sobra em quantas diárias o pet ainda pode usar depois desta baixa.
    const remaining = active.reduce((sum, p) => {
      const left = remainingOf(p) - (p.id === purchase.id && used ? 1 : 0);
      return sum + (left <= 0 ? 0 : left);
    }, 0);
    return { alreadyUsed: !used, purchaseId: purchase.id, remaining, offerSingle: remaining <= 0, weeklyLimitReached: false };
  }

  /** Desfaz a baixa de um atendimento (desfazer entrada): devolve a diária ao pacote. */
  async releaseForAppointment(
    tx: Prisma.TransactionClient,
    shopId: string,
    appointmentId: string,
  ): Promise<void> {
    const usage = await tx.packageUsage.findFirst({
      where: { shopId, appointmentId },
      select: { id: true, purchaseId: true },
    });
    if (!usage) return;
    await tx.packageUsage.delete({ where: { id: usage.id } });
    await tx.packagePurchase.updateMany({
      where: { id: usage.purchaseId, daysBought: { not: null }, daysUsed: { gt: 0 } },
      data: { daysUsed: { decrement: 1 } },
    });
  }

  /** Saldo do pet: soma das compras em vigor e a linha de cada uma, pela ordem de consumo. */
  async petBalance(shopId: string, petId: string): Promise<PetBalance | null> {
    const rows = await this.prisma.packagePurchase.findMany({
      where: { shopId, petId },
      select: { id: true, kind: true, daysBought: true, daysUsed: true, expiresAt: true },
    });
    const active = rows.filter((r) => isActive(r, this.clock.now()));
    if (!active.length) return null;
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { name: true },
    });
    if (!pet) return null;
    return {
      pet: { id: petId, name: pet.name },
      available: active.reduce((sum, p) => sum + remainingOf(p), 0),
      purchases: byExpiry(active).map((p) => ({
        id: p.id,
        kind: kindOf(p.kind),
        remaining: remainingOf(p),
        expiresAt: p.expiresAt?.toISOString() ?? null,
      })),
    };
  }

  /** Soma dos saldos dos pets do tutor (tela de clientes). */
  async clientBalance(shopId: string, clientId: string): Promise<ClientBalance> {
    const rows = await this.prisma.packagePurchase.findMany({
      where: { shopId, clientId },
      select: { petId: true, daysBought: true, daysUsed: true, expiresAt: true },
    });
    const now = this.clock.now();
    const byPet = new Map<string, number>();
    for (const r of rows) {
      if (!isActive(r, now)) continue;
      byPet.set(r.petId, (byPet.get(r.petId) ?? 0) + remainingOf(r));
    }
    const pets = [...byPet].map(([petId, available]) => ({ petId, available }));
    return { available: pets.reduce((s, p) => s + p.available, 0), pets };
  }
}

/** BillingType do banco; a compra só é pacote ou mensal. */
const kindOf = (kind: string): 'pacote' | 'mensal' => (kind === 'mensal' ? 'mensal' : 'pacote');

const noBalance = (): BalanceUse => ({
  alreadyUsed: false,
  purchaseId: null,
  remaining: 0,
  offerSingle: true,
  weeklyLimitReached: false,
});

const limitReached = (purchaseId: string): BalanceUse => ({
  alreadyUsed: false,
  purchaseId,
  remaining: 0,
  offerSingle: true,
  weeklyLimitReached: true,
});

/** UNIQUE do appointment_id: o atendimento já tinha baixado. */
const isUniqueViolation = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002';

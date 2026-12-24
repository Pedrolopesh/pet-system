/**
 * Regras do saldo de pacote e mensal (PET-44), sem banco: dá para testar isolado.
 */

import { localDay, startOfLocalDay } from '../../common/time.js';

/** Vence 30 dias corridos depois da compra (PET-44). */
export const MONTHLY_DAYS = 30;

/** Diárias que ainda podem ser usadas numa compra (mensal não tem total). */
export const remainingOf = (p: { daysBought: number | null; daysUsed: number }): number =>
  p.daysBought === null ? Infinity : p.daysBought - p.daysUsed;

/**
 * Compras em vigor agora: não vencidas e com diária para usar. O vencimento vale até o fim do dia
 * em que expira, então uma compra que expira hoje ainda pode ser usada hoje.
 */
export function isActive(
  p: { expiresAt: Date | null; daysBought: number | null; daysUsed: number },
  now: Date,
): boolean {
  return (
    (p.expiresAt === null || p.expiresAt.getTime() + DAY_MS > now.getTime()) && remainingOf(p) > 0
  );
}

const DAY_MS = 86_400_000;

/** Vencimento gravado na compra: a data da compra mais `days` dias; sem validade, sem vencimento. */
export function expiresOn(purchasedAt: Date, days: number | null): Date | null {
  if (days === null) return null;
  const e = new Date(purchasedAt);
  e.setUTCDate(e.getUTCDate() + days);
  return e;
}

/**
 * Compras em vigor em ordem de consumo: primeiro o que vence antes, depois o que foi comprado
 * primeiro. Sem vencimento fica por último.
 */
export function byExpiry<T extends { expiresAt: Date | null; purchasedAt?: Date }>(purchases: T[]): T[] {
  return [...purchases].sort((a, b) => {
    if (a.expiresAt === null) return b.expiresAt === null ? 0 : 1;
    if (b.expiresAt === null) return -1;
    if (a.expiresAt.getTime() !== b.expiresAt.getTime())
      return a.expiresAt.getTime() - b.expiresAt.getTime();
    return (a.purchasedAt?.getTime() ?? 0) - (b.purchasedAt?.getTime() ?? 0);
  });
}

/**
 * Limites da semana (segunda a domingo, no fuso da loja) em que `startsAt` cai.
 * O limite do mensal conta os dias dessa semana; a semana começa na segunda.
 */
export function weekBounds(startsAt: Date, timeZone: string): { start: number; end: number } {
  const day = localDay(startsAt, timeZone);
  const monday = new Date(`${day}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const start = startOfLocalDay(monday, timeZone);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

/**
 * Diárias usadas na semana do mensal, incluindo a baixa que está sendo conferida (se ela ainda não
 * foi contada). Falta e cancelamento não viram baixa, então nunca entram aqui.
 */
export function weeklyCount<T extends { usedAt: Date; appointmentId: string }>(
  usages: T[],
  startsAt: Date,
  timeZone: string,
  candidate?: { appointmentId: string; usedAt: Date } | null,
): number {
  const { start, end } = weekBounds(startsAt, timeZone);
  const inWeek = usages.filter((u) => u.usedAt.getTime() >= start && u.usedAt.getTime() < end);
  if (candidate && !inWeek.some((u) => u.appointmentId === candidate.appointmentId))
    return inWeek.length + 1;
  return inWeek.length;
}

/**
 * Reparte os dias pedidos de uma semana entre o plano e a diária avulsa (PET-76). `booked` são os
 * dias já agendados pelo plano na semana: eles não contam de novo.
 */
export function splitByPlan(
  booked: ReadonlySet<string>,
  days: readonly string[],
  limit: number,
): { covered: string[]; single: string[] } {
  const counted = new Set(booked);
  const covered: string[] = [];
  const single: string[] = [];
  for (const day of days) {
    if (counted.has(day) || counted.size < limit) {
      counted.add(day);
      covered.push(day);
    } else single.push(day);
  }
  return { covered, single };
}

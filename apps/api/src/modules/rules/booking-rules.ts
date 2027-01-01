/**
 * Regras da creche para reservas (PET-76), sem banco: dá para testar isolado.
 * Tudo vazio (null) mantém o comportamento de antes, e nada vale para loja sem creche.
 */
import { DEFAULT_SHOP_RULES, type UserRole } from '@petsystem/contracts';

export const isCrecheShop = (businessTypes: readonly string[]): boolean =>
  businessTypes.includes('creche') || businessTypes.includes('hotel');

/** Vagas de partida da creche nova (valor recomendado, o dono ajusta); loja sem creche não recebe. */
export const startingCapacity = (businessTypes: readonly string[]): { daycareCapacity?: number } =>
  isCrecheShop(businessTypes) ? { daycareCapacity: DEFAULT_SHOP_RULES.daycareSlots } : {};

/** Dono e gerente sempre confirmam; o atendente só não confirma se a creche desligou. */
export function canConfirmReservations(
  role: UserRole,
  isCreche: boolean,
  attendantCanConfirm: boolean | null,
): boolean {
  if (!isCreche || role !== 'atendente') return true;
  return attendantCanConfirm !== false;
}

/** Pedido sem resposta há mais tempo que o prazo da creche. */
export function isOverdue(createdAt: Date, responseHours: number | null, now: Date): boolean {
  if (responseHours === null) return false;
  return now.getTime() - createdAt.getTime() > responseHours * 3_600_000;
}

export const weekdaysToMask = (days: readonly number[]): number =>
  days.reduce((mask, d) => mask | (1 << d), 0);

export const maskToWeekdays = (mask: number): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => (mask & (1 << d)) !== 0);

/** O dia da semana (0 = domingo) cai num dos dias fechados da loja? */
export function isClosedWeekday(day: string, closedWeekdays: readonly number[]): boolean {
  return closedWeekdays.includes(new Date(`${day}T12:00:00Z`).getUTCDay());
}

/**
 * Há van no dia? O calendário "sem transporte" sempre tira. Depois vale a exceção por data (quando
 * tem lugares preenchidos) e, sem ela, o dia da semana.
 */
export function vanRunsOn(
  day: string,
  opts: {
    weekdays: readonly number[] | null;
    exceptionSeats: number | null | undefined;
    calendarBlocked: boolean;
  },
): boolean {
  if (opts.calendarBlocked) return false;
  if (opts.exceptionSeats !== null && opts.exceptionSeats !== undefined)
    return opts.exceptionSeats > 0;
  return opts.weekdays === null || opts.weekdays.includes(new Date(`${day}T12:00:00Z`).getUTCDay());
}

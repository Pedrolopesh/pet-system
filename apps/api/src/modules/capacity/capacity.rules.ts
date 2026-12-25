import {
  addDays,
  type CapacityConflict,
  type CapacityException,
  type CapacitySettings,
  ERROR_CODES,
  overbookCeiling,
  overbookVerdict,
  type ServiceLine,
  type SlotUsage,
  slotUsage,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { localDay } from '../../common/time.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Atendimentos que contam vaga, lugar e preço de transporte, no estado em que vão ser gravados.
 * `serviceLine` e `occupiesSlot` vêm do serviço; `serviceId` é o do atendimento (serviço do portal).
 */
export type Booking = {
  serviceId: string;
  serviceLine: ServiceLine;
  /** Pet da reserva: com ele a lotação da turma também é conferida (PET-120). */
  petId?: string;
  /** Serviço ligado ao campo "ocupa vaga" (linha do serviço). */
  occupiesSlot: boolean;
  withTransport: boolean;
  startsAt: Date;
  endsAt: Date;
};

/** Os dias que o atendimento ocupa (dia de entrada e dia de saída). */
export type BookingDays = { startDay: string; endDay: string } & SlotUsage;

/**
 * Os dias que o atendimento ocupa, contados no fuso da loja (`tz`), como o horário de funcionamento:
 * - creche (serviço que ocupa vaga): 1 vaga no dia em que começa;
 * - hospedagem (serviço que ocupa vaga): 1 vaga em cada noite entre a entrada e a saída;
 * - com transporte: 1 lugar no dia; na hospedagem de vários dias, na entrada e na saída.
 * A entrada e a saída no mesmo dia contam uma vaga só (o dia pode aparecer duas vezes na hospedagem).
 */
export function bookingDays(b: Booking, tz: string): BookingDays {
  const startDay = localDay(b.startsAt, tz);
  const endDay = localDay(b.endsAt, tz);
  const { occupiesSlot, serviceLine, withTransport } = b;
  return {
    startDay,
    endDay,
    ...slotUsage({ occupiesSlot, serviceLine, withTransport, startDay, endDay }),
  };
}

/** Um cliente de transação do Prisma (a mesma da reserva). */
export type Txs = Prisma.TransactionClient;

/**
 * Trava a reserva nova (e, na remarcação, os dias do que está sendo remarcado) antes da checagem:
 * duas reservas na última vaga, uma de cada vez.
 */
export async function lockBooking(
  tx: Txs,
  shopId: string,
  days: BookingDays,
  tz: string,
  ignoreId?: string,
): Promise<void> {
  await lockDays(tx, shopId, bookingLockDays(days.startDay, days.endDay));
  if (ignoreId) {
    const current = await tx.appointment.findFirst({
      where: { id: ignoreId, shopId },
      select: { startsAt: true, endsAt: true },
    });
    if (current) {
      await lockDays(
        tx,
        shopId,
        bookingLockDays(localDay(current.startsAt, tz), localDay(current.endsAt, tz)),
      );
    }
  }
}

/** Trava por loja e dia (advisory lock), para a checagem e a gravação não corridarem entre duas reservas. */
export async function lockDays(
  tx: { $executeRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<number> },
  shopId: string,
  days: string[],
): Promise<void> {
  for (const day of [...new Set(days)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${shopId}), hashtext(${day}))`;
  }
}

/** Limites do dia: na exceção, o campo vazio usa o número fixo da loja. */
export const limitOn = (
  fixed: CapacitySettings | null | undefined,
  exception: CapacityException | null | undefined,
): CapacitySettings => ({
  daycareCapacity: pick(fixed?.daycareCapacity, exception?.daycareCapacity),
  boardingCapacity: pick(fixed?.boardingCapacity, exception?.boardingCapacity),
  transportSeats: pick(fixed?.transportSeats, exception?.transportSeats),
});

const pick = (fixed: number | null | undefined, ex: number | null | undefined): number | null => {
  const value = ex ?? fixed;
  return value ?? null;
};

/**
 * Recusa se algum dia estourou. `allow` é quem pode encaixar (dono e gerente) e `confirmed` é a
 * confirmação do aviso: sem os dois, é 409. Quem encaixa recebe os conflitos para gravar a marca.
 */
export function assertCapacity(
  conflicts: CapacityConflict[],
  allow: boolean,
  confirmed: boolean,
): CapacityConflict[] {
  if (!conflicts.length) return [];
  const first = conflicts[0]!;
  if (!allow) {
    throw new AppError(409, codeOf(first.kind), limitMessage(first), { conflicts });
  }
  if (!confirmed) {
    const labels = conflicts.map((c) => c.label).join(', ');
    throw new AppError(
      409,
      codeOf(first.kind),
      `Acima do limite (${labels}). Confirme para encaixar.`,
      { conflicts, needsConfirmation: true },
    );
  }
  return conflicts;
}

/**
 * Teto de encaixe das Regras da creche (vaga de creche e de hotel; a van não tem percentual). Acima
 * dele nem quem encaixa passa, e por isso não vai `needsConfirmation`.
 */
export function assertCeiling(conflicts: CapacityConflict[], percent: number): void {
  const barred = conflicts.find(
    (c) => c.kind !== 'transporte' && overbookVerdict(c.used, c.limit, percent) === 'barrado',
  );
  if (!barred) return;
  throw new AppError(
    409,
    codeOf(barred.kind),
    `O teto de encaixe desse dia já foi atingido (máximo de ${overbookCeiling(barred.limit, percent)}).`,
    { conflicts, ceilingReached: true },
  );
}

/** A marca de encaixe (quem confirmou e quando) que grava no atendimento; null se não encaixou. */
export const overCapacityStamp = (
  conflicts: CapacityConflict[],
  userId: string | null,
  now: Date,
): { overCapacity: boolean; overCapacityBy: string | null; overCapacityAt: Date | null } =>
  conflicts.length && userId
    ? { overCapacity: true, overCapacityBy: userId, overCapacityAt: now }
    : { overCapacity: false, overCapacityBy: null, overCapacityAt: null };

export function codeOf(kind: CapacityConflict['kind']): string {
  return kind === 'transporte' ? ERROR_CODES.TRANSPORT_FULL : ERROR_CODES.CAPACITY_FULL;
}

export function limitMessage(c: CapacityConflict): string {
  if (c.kind === 'transporte')
    return c.limit === 0
      ? 'Sem transporte nesse dia. Fale com a creche.'
      : `Sem lugar no transporte nesse dia (${c.label}).`;
  if (c.kind === 'hospedagem') return `Sem vagas de hospedagem nesse dia (${c.label}).`;
  if (c.turma) return `Sem vagas na turma ${c.label} nesse dia.`;
  return c.limit === 0
    ? 'A creche está fechada nesse dia. Fale com a creche.'
    : `Sem vagas de creche nesse dia (${c.label}).`;
}

/** Exceção do dia, no contrato (o dia volta como AAAA-MM-DD). */
export function toException(row: {
  id: string;
  day: Date;
  daycareCapacity: number | null;
  boardingCapacity: number | null;
  transportSeats: number | null;
  note: string;
}): CapacityException {
  return {
    id: row.id,
    day: dayOf(row.day),
    daycareCapacity: row.daycareCapacity,
    boardingCapacity: row.boardingCapacity,
    transportSeats: row.transportSeats,
    note: row.note,
  };
}

/** Dia (AAAA-MM-DD) de um dia de banco (Date) ou de um instante: dias de banco são meia-noite UTC. */
export const dayOf = (d: Date): string => d.toISOString().slice(0, 10);

/** Dia de banco (meia-noite UTC) a partir de AAAA-MM-DD. */
export const dbDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

/** Dias cobertos por um período consultado, de `from` em diante. */
export const periodDays = (from: string, days: number): string[] => {
  const out: string[] = [];
  for (let i = 0; i < days; i++) out.push(addDays(from, i));
  return out;
};

/** Dias que uma reserva toca (entrada até saída), para travar e consultar. */
export const bookingLockDays = (startDay: string, endDay: string): string[] => {
  const out: string[] = [];
  for (let d = startDay; d <= endDay; d = addDays(d, 1)) out.push(d);
  return out;
};
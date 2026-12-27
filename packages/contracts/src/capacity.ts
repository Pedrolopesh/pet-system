import { z } from 'zod';

import type { ServiceLine } from './catalog.js';
import { optionalText } from './common.js';

/**
 * Vagas e transporte por dia (PET-4). A loja tem vagas fixas de creche (por dia) e de hospedagem
 * (por noite) e lugares de transporte por dia. Vazio (null) = sem limite. Datas específicas podem
 * ter exceção: um campo vazio na exceção usa o número fixo da loja.
 */

/** Dia local (YYYY-MM-DD) válido no calendário. */
export const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'dia no formato AAAA-MM-DD')
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d;
  }, 'dia inválido');

/** Limite de vagas ou lugares: inteiro >= 0. null = sem limite. */
export const capacityLimitSchema = z.number().int().min(0).max(10_000).nullable();

export type CapacitySettings = {
  /** Vagas de creche por dia. */
  daycareCapacity: number | null;
  /** Vagas de hospedagem por noite. */
  boardingCapacity: number | null;
  /** Lugares de transporte por dia. */
  transportSeats: number | null;
};

export const capacitySettingsSchema = z
  .object({
    daycareCapacity: capacityLimitSchema,
    boardingCapacity: capacityLimitSchema,
    transportSeats: capacityLimitSchema,
    /** Tirar o limite (vazio) ou zerar fecha ou abre a casa de vez: só vale com a confirmação. */
    confirm: z.boolean(),
  })
  .partial();
export type CapacitySettingsInput = z.infer<typeof capacitySettingsSchema>;

export const capacityExceptionInputSchema = z.object({
  day: daySchema,
  /** 0 = dia sem creche. Vazio = usa o número fixo da loja. */
  daycareCapacity: capacityLimitSchema.default(null),
  boardingCapacity: capacityLimitSchema.default(null),
  /** 0 = dia sem transporte (não fecha a creche sozinho). */
  transportSeats: capacityLimitSchema.default(null),
  note: optionalText(200),
});
export type CapacityExceptionInput = z.input<typeof capacityExceptionInputSchema>;

export const capacityExceptionUpdateSchema = z.object({
  daycareCapacity: capacityLimitSchema.optional(),
  boardingCapacity: capacityLimitSchema.optional(),
  transportSeats: capacityLimitSchema.optional(),
  note: z.string().trim().max(200).optional(),
});
export type CapacityExceptionUpdate = z.infer<typeof capacityExceptionUpdateSchema>;

export type CapacityException = {
  id: string;
  day: string;
  daycareCapacity: number | null;
  boardingCapacity: number | null;
  transportSeats: number | null;
  note: string;
};

/** Período consultado: a partir de `from`, `days` dias locais. */
export const capacityPeriodQuerySchema = z.object({
  from: daySchema,
  days: z.coerce.number().int().min(1).max(366).default(1),
});

/** Edição de uma exceção já cadastrada: ausente mantém, null volta a usar o número fixo. */
export const capacityExceptionEditSchema = z.object({
  daycareCapacity: capacityLimitSchema.nullable().optional(),
  boardingCapacity: capacityLimitSchema.nullable().optional(),
  transportSeats: capacityLimitSchema.nullable().optional(),
  note: z.string().trim().max(200).optional(),
});
export type CapacityExceptionEdit = z.infer<typeof capacityExceptionEditSchema>;

/** Uso e limite de um recurso no dia. `limit` null = sem limite. */
export type Usage = { used: number; limit: number | null };

export type DayOccupancy = {
  day: string;
  daycare: Usage;
  boarding: Usage;
  transport: Usage;
  /** Exceção cadastrada para o dia (null = vale o número fixo). */
  exception: CapacityException | null;
};

/** O que fica sem espaço numa reserva recusada (ou encaixada acima do limite). */
export type CapacityConflict = {
  kind: 'creche' | 'hospedagem' | 'transporte';
  day: string;
  /** Ocupação com a reserva nova. */
  used: number;
  limit: number;
  /** Texto do aviso, ex.: "21/20". */
  label: string;
  /** Preenchido quando quem estourou foi a lotação da turma do pet (PET-120), não a creche toda. */
  turma?: 'filhotes' | 'pequenos' | 'medios' | 'grandes';
};

/** Soma `n` dias a um dia YYYY-MM-DD (aritmética de calendário, sem fuso). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Dias de `from` (inclusive) a `to` (exclusive). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Dias em que um atendimento ocupa vaga de creche, vaga de hospedagem e lugar de transporte. */
export type SlotUsage = { daycare: string[]; boarding: string[]; transport: string[] };

/**
 * Regra de ocupação de um atendimento, a partir dos dias locais de entrada e saída:
 * - creche (serviço que ocupa vaga, linha creche): 1 vaga no dia em que começa;
 * - hospedagem (serviço que ocupa vaga, linha hospedagem): 1 vaga em cada noite entre a entrada e a
 *   saída (no mínimo a noite da entrada);
 * - com transporte: 1 lugar no dia; na hospedagem, no dia de entrada e no de saída.
 * Serviço sem "ocupa vaga" (banho, tosa, consulta, vacina) nunca conta vaga.
 */
export function slotUsage(a: {
  occupiesSlot: boolean;
  serviceLine: ServiceLine;
  withTransport: boolean;
  startDay: string;
  endDay: string;
}): SlotUsage {
  const boarding = a.serviceLine === 'hospedagem';
  const nights = a.endDay > a.startDay ? daysBetween(a.startDay, a.endDay) : [a.startDay];
  return {
    daycare: a.occupiesSlot && a.serviceLine === 'creche' ? [a.startDay] : [],
    boarding: a.occupiesSlot && boarding ? nights : [],
    transport: a.withTransport
      ? boarding && a.endDay !== a.startDay
        ? [a.startDay, a.endDay]
        : [a.startDay]
      : [],
  };
}

/** Uso que a versão nova de um atendimento acrescenta em relação à antiga (remarcação). */
export function addedUsage(before: SlotUsage, after: SlotUsage): SlotUsage {
  const minus = (a: string[], b: string[]) => a.filter((d) => !b.includes(d));
  return {
    daycare: minus(after.daycare, before.daycare),
    boarding: minus(after.boarding, before.boarding),
    transport: minus(after.transport, before.transport),
  };
}

/** Na exceção, o campo vazio usa o número fixo da loja. */
export const effectiveLimit = (
  fixed: number | null,
  exception: number | null | undefined,
): number | null => exception ?? fixed;

type Limits = CapacitySettings;

/**
 * Confere se cabe uma reserva nova. `used` é a ocupação atual por dia (sem a reserva) e
 * `limitsOf` o limite efetivo do dia. Devolve o que estoura (vazio = cabe).
 */
export function capacityConflicts(
  usage: SlotUsage,
  used: (kind: keyof SlotUsage, day: string) => number,
  limitsOf: (day: string) => Limits,
): CapacityConflict[] {
  const out: CapacityConflict[] = [];
  const check = (kind: keyof SlotUsage, label: CapacityConflict['kind'], field: keyof Limits) => {
    const counted = new Set<string>();
    for (const day of usage[kind]) {
      const limit = limitsOf(day)[field];
      if (limit === null) continue;
      // O dia que a reserva usa duas vezes (entrada e saída no mesmo dia) conta uma vaga só.
      const next = used(kind, day) + (counted.has(day) ? 0 : 1);
      counted.add(day);
      if (next > limit) out.push({ kind: label, day, used: next, limit, label: `${next}/${limit}` });
    }
  };
  check('daycare', 'creche', 'daycareCapacity');
  check('boarding', 'hospedagem', 'boardingCapacity');
  check('transport', 'transporte', 'transportSeats');
  return out;
}

/** Soma o uso de vários atendimentos por dia. */
export function tallyUsage(usages: SlotUsage[]): Record<keyof SlotUsage, Map<string, number>> {
  const tally = {
    daycare: new Map<string, number>(),
    boarding: new Map<string, number>(),
    transport: new Map<string, number>(),
  };
  for (const u of usages) {
    for (const kind of ['daycare', 'boarding', 'transport'] as const) {
      for (const day of u[kind]) tally[kind].set(day, (tally[kind].get(day) ?? 0) + 1);
    }
  }
  return tally;
}

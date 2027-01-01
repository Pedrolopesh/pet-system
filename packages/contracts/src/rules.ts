import { z } from 'zod';

/**
 * Regras da creche (PET-41): quantos pets cabem na creche, no hotel e na van e até quanto a loja
 * aceita encaixar acima do limite. Um contrato só: PET-4, PET-30 e PET-31 leem estes números.
 */

export type ShopRules = {
  /** Vagas de creche por dia. */
  daycareSlots: number;
  /** Vagas de hotel por noite. */
  boardingSlots: number;
  /** Lugares na van por dia. */
  vanSeats: number;
  /** Teto de encaixe, em % do limite do dia (110 = até 10% acima). */
  overbookPercent: number;
  /** O atendente também confirma reservas (PET-76). null = não preenchido: confirma, como antes. */
  attendantCanConfirm: boolean | null;
  /** Horas para responder um pedido; passado o prazo ele aparece em destaque. null = sem prazo. */
  responseHours: number | null;
  /** Dias da semana com van (0 = domingo). null = não preenchido: todos os dias. */
  vanWeekdays: number[] | null;
  /** Dias da semana fechados para creche (0 = domingo). Padrão: só o domingo. */
  closedWeekdays: number[];
  /** Em dia lotado, o dono e o gerente encaixam também pela Agenda de vagas. */
  overbookOnVagas: boolean;
  /**
   * Pet com vacina vencida na entrada (PET-119). false (padrão recomendado) = recebe, mas exige o
   * motivo registrado; true = a creche não recebe até a carteira ser atualizada.
   */
  blockExpiredVaccine: boolean;
  /** Turmas (PET-120): filhote até tantos meses; pequeno até tantos kg; médio até tantos kg; acima, grande. */
  puppyMaxMonths: number;
  smallMaxKg: number;
  mediumMaxKg: number;
  /** Lotação de cada turma. null = sem número definido: não bloqueia nada. */
  turmaSlotsFilhotes: number | null;
  turmaSlotsPequenos: number | null;
  turmaSlotsMedios: number | null;
  turmaSlotsGrandes: number | null;
};

/** Padrões provisórios: valem só enquanto a loja não salvou regra. */
export const DEFAULT_SHOP_RULES: Readonly<ShopRules> = {
  daycareSlots: 25,
  boardingSlots: 15,
  vanSeats: 10,
  overbookPercent: 110,
  attendantCanConfirm: null,
  responseHours: null,
  vanWeekdays: null,
  closedWeekdays: [0],
  overbookOnVagas: true,
  blockExpiredVaccine: false,
  puppyMaxMonths: 12,
  smallMaxKg: 10,
  mediumMaxKg: 20,
  turmaSlotsFilhotes: null,
  turmaSlotsPequenos: null,
  turmaSlotsMedios: null,
  turmaSlotsGrandes: null,
};

/** Já vem preenchido no formulário de uma creche que ainda não salvou; só vale depois de salvar. */
export const SUGGESTED_BOOKING_RULES = {
  attendantCanConfirm: true,
  responseHours: 24,
  vanWeekdays: [1, 2, 3, 4, 5],
};

export const RESPONSE_HOURS_RANGE = { min: 1, max: 168 } as const;

/** Se quem está logado confirma reservas e, se não, quem chamar. */
export type ConfirmationAccess = {
  canConfirm: boolean;
  /** Nomes de quem confirma sempre (dono e gerente). */
  approvers: string[];
};

/** Contador do mensal numa semana: dias já agendados pelo plano e o limite do plano. */
export type WeekPlan = { used: number; limit: number };

/** O contador visto de um dia: `dayIncluded` = o dia já está entre os contados. */
export type DayPlan = WeekPlan & { dayIncluded: boolean };

/** "2 de 3 nesta semana". */
export const weekPlanText = (p: WeekPlan): string => `${p.used} de ${p.limit} nesta semana`;

/** O dia só entra como diária avulsa. */
export const needsSingle = (p: DayPlan): boolean => !p.dayIncluded && p.used >= p.limit;

export const SHOP_RULES_RANGES = {
  daycareSlots: { min: 1, max: 500 },
  boardingSlots: { min: 0, max: 500 },
  vanSeats: { min: 0, max: 100 },
  overbookPercent: { min: 100, max: 200 },
} as const;

const range = (field: keyof typeof SHOP_RULES_RANGES) =>
  z.number().int().min(SHOP_RULES_RANGES[field].min).max(SHOP_RULES_RANGES[field].max);

const turmaSlots = z.number().int().min(0).max(500).nullable();

/** Edição: o que não vier fica como está. */
export const shopRulesSchema = z
  .object({
    daycareSlots: range('daycareSlots'),
    boardingSlots: range('boardingSlots'),
    vanSeats: range('vanSeats'),
    overbookPercent: range('overbookPercent'),
    attendantCanConfirm: z.boolean().nullable(),
    responseHours: z
      .number()
      .int()
      .min(RESPONSE_HOURS_RANGE.min)
      .max(RESPONSE_HOURS_RANGE.max)
      .nullable(),
    vanWeekdays: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .transform((days) => [...new Set(days)].sort())
      .nullable(),
    closedWeekdays: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .transform((days) => [...new Set(days)].sort()),
    overbookOnVagas: z.boolean(),
    blockExpiredVaccine: z.boolean(),
    puppyMaxMonths: z.number().int().min(1).max(36),
    smallMaxKg: z.number().int().min(1).max(100),
    mediumMaxKg: z.number().int().min(2).max(150),
    turmaSlotsFilhotes: turmaSlots,
    turmaSlotsPequenos: turmaSlots,
    turmaSlotsMedios: turmaSlots,
    turmaSlotsGrandes: turmaSlots,
  })
  .partial()
  .refine(
    (r) => r.smallMaxKg === undefined || r.mediumMaxKg === undefined || r.smallMaxKg < r.mediumMaxKg,
    { path: ['mediumMaxKg'], message: 'o limite do médio precisa ser maior que o do pequeno' },
  );
export type ShopRulesInput = z.infer<typeof shopRulesSchema>;

/** Teto de encaixe de uma linha: limite do dia × percentual ÷ 100, arredondado para cima. */
export function overbookCeiling(limit: number, percent: number): number {
  return Math.ceil((limit * percent) / 100);
}

/**
 * Confere um encaixe numa linha (creche ou hotel). `used` é a ocupação do dia com o pet novo.
 * 'ok' cabe no limite; 'encaixe' passa do limite mas cabe no teto (só dono ou gerente);
 * 'barrado' passa do teto. A van fica de fora: o PET-4 já bloqueia lugar na van.
 */
export function overbookVerdict(
  used: number,
  limit: number,
  percent: number,
): 'ok' | 'encaixe' | 'barrado' {
  if (used <= limit) return 'ok';
  return used <= overbookCeiling(limit, percent) ? 'encaixe' : 'barrado';
}

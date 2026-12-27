import { z } from 'zod';

import { centsSchema, requiredText } from './common.js';
import type { ROLES } from './people.js';

/** Quem pode executar um serviço agendado online. */
export const PERFORMER_ROLES = ['banho', 'veterinario', 'cuidador'] as const;

export const CATEGORIES = [
  'racao',
  'petisco',
  'higiene',
  'acessorio',
  'farmacia',
  'servico',
] as const;
export const categorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof categorySchema>;

/**
 * Forma de cobrança de um serviço da creche. O transporte é cobrado por dia de uso (ida e volta num
 * preço só).
 */
export const BILLING_TYPES = ['diaria', 'pacote', 'mensal', 'pernoite', 'transporte'] as const;
export const billingTypeSchema = z.enum(BILLING_TYPES);
export type BillingType = z.infer<typeof billingTypeSchema>;

/** Linha do serviço: o financeiro agrupa por ela. */
export const SERVICE_LINES = ['creche', 'hospedagem', 'transporte'] as const;
export const serviceLineSchema = z.enum(SERVICE_LINES);
export type ServiceLine = z.infer<typeof serviceLineSchema>;

/** Diárias no pacote (só pacote, obrigatório). */
const packageDaysSchema = z.number().int().min(1).max(365);
/** Validade do mensal quando o serviço não tem valor cadastrado. */
export const MONTHLY_VALIDITY_DAYS = 30;

/** Validade que vale na venda: no mensal o vazio é o valor de partida; no pacote, sem prazo. */
export const validityDaysOf = (
  billingType: BillingType | null | undefined,
  validityDays: number | null,
): number | null =>
  billingType === 'mensal' ? (validityDays ?? MONTHLY_VALIDITY_DAYS) : validityDays;

/** Validade em dias (pacote: vazio = sem prazo; mensal: vazio = MONTHLY_VALIDITY_DAYS). */
const validityDaysSchema = z.number().int().min(1).max(3650);
/** Dias por semana do mensal (só mensal, opcional: vazio = uso livre). */
const daysPerWeekSchema = z.number().int().min(1).max(7);

/** Campos de cobrança de um produto, já no estado final (criação ou edição mesclada). */
export type ServiceBilling = {
  category: Category;
  billingType?: BillingType | null | undefined;
  serviceLine?: ServiceLine | null | undefined;
  packageDays?: number | null | undefined;
  validityDays?: number | null | undefined;
  daysPerWeek?: number | null | undefined;
  /** Ocupa vaga de creche ou hospedagem (PET-4). */
  occupiesSlot?: boolean | undefined;
};
export type BillingIssue = { path: Exclude<keyof ServiceBilling, 'category'>; message: string };

const BILLING_FIELDS = [
  'billingType',
  'serviceLine',
  'packageDays',
  'validityDays',
  'daysPerWeek',
] as const;

/**
 * Regras cruzadas da forma de cobrança. Usada pelo schema de criação e pela API na edição, sobre o
 * produto já mesclado com a mudança. Serviço sem forma de cobrança conta como diária.
 */
export function serviceBillingIssues(p: ServiceBilling): BillingIssue[] {
  const has = (v: unknown) => v !== null && v !== undefined;
  if (p.category !== 'servico') {
    const issues: BillingIssue[] = BILLING_FIELDS.filter((path) => has(p[path])).map((path) => ({
      path,
      message: 'só serviços têm forma de cobrança',
    }));
    if (p.occupiesSlot) issues.push({ path: 'occupiesSlot', message: 'só serviços ocupam vaga' });
    return issues;
  }
  const issues: BillingIssue[] = [];
  if (p.occupiesSlot && (p.serviceLine ?? 'creche') === 'transporte') {
    issues.push({
      path: 'occupiesSlot',
      message: 'só serviços de creche ou hospedagem ocupam vaga',
    });
  }
  const billing = p.billingType ?? 'diaria';
  if (billing === 'pacote' && !has(p.packageDays)) {
    issues.push({ path: 'packageDays', message: 'informe as diárias do pacote' });
  }
  if (billing !== 'pacote' && has(p.packageDays)) {
    issues.push({ path: 'packageDays', message: 'só o pacote tem diárias no pacote' });
  }
  if (billing !== 'pacote' && billing !== 'mensal' && has(p.validityDays)) {
    issues.push({ path: 'validityDays', message: 'só o pacote e o mensal têm validade' });
  }
  if (billing !== 'mensal' && has(p.daysPerWeek)) {
    issues.push({ path: 'daysPerWeek', message: 'só o mensal tem dias por semana' });
  }
  return issues;
}

/** Serviço e pacote ativos não podem custar R$ 0,00: o tutor veria e pagaria nada. */
export const PRICE_ZERO_MESSAGE =
  'Serviço e pacote precisam ter preço maior que R$ 0,00. Informe o valor cobrado antes de salvar.';

export const productInputSchema = z
  .object({
    name: requiredText(80),
    category: categorySchema,
    price: centsSchema,
    cost: centsSchema,
    /** Serviços (banho, tosa) não controlam estoque: null. */
    stock: z.number().int().min(0).max(1_000_000).nullable(),
    minStock: z.number().int().min(0).max(1_000_000).default(0),
    /** Duração padrão na agenda (só serviços). */
    durationMinutes: z
      .number()
      .int()
      .min(10)
      .max(12 * 60)
      .nullable()
      .default(null),
    /** Aparece no agendamento online e quem executa (só serviços). */
    onlineBooking: z.boolean().default(false),
    performerRole: z.enum(PERFORMER_ROLES).nullable().default(null),
    /** Forma de cobrança e linha (só serviços). Serviço sem elas fica diária na linha creche. */
    billingType: billingTypeSchema.optional(),
    serviceLine: serviceLineSchema.optional(),
    packageDays: packageDaysSchema.nullable().default(null),
    validityDays: validityDaysSchema.nullable().default(null),
    daysPerWeek: daysPerWeekSchema.nullable().default(null),
    /**
     * Conta vaga na linha do serviço (creche por dia, hospedagem por noite). Ligado em diárias,
     * pacotes, mensais e pernoites; banho, tosa, consulta e vacina ficam desligados.
     */
    occupiesSlot: z.boolean().default(false),
  })
  .superRefine((p, ctx) => {
    for (const issue of serviceBillingIssues(p)) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
  })
  .refine((p) => p.category !== 'servico' || p.price > 0, {
    path: ['price'],
    message: PRICE_ZERO_MESSAGE,
  })
  .refine((p) => p.category !== 'servico' || p.stock === null, {
    path: ['stock'],
    message: 'serviços não têm estoque',
  })
  .refine((p) => p.category === 'servico' || p.durationMinutes === null, {
    path: ['durationMinutes'],
    message: 'só serviços têm duração',
  });
export type ProductInput = z.input<typeof productInputSchema>;

export const productUpdateSchema = z.object({
  name: requiredText(80).optional(),
  category: categorySchema.optional(),
  price: centsSchema.optional(),
  cost: centsSchema.optional(),
  minStock: z.number().int().min(0).max(1_000_000).optional(),
  durationMinutes: z
    .number()
    .int()
    .min(10)
    .max(12 * 60)
    .nullable()
    .optional(),
  onlineBooking: z.boolean().optional(),
  performerRole: z.enum(PERFORMER_ROLES).nullable().optional(),
  /** A combinação final é conferida pela API com serviceBillingIssues. */
  billingType: billingTypeSchema.optional(),
  serviceLine: serviceLineSchema.optional(),
  packageDays: packageDaysSchema.nullable().optional(),
  validityDays: validityDaysSchema.nullable().optional(),
  daysPerWeek: daysPerWeekSchema.nullable().optional(),
  occupiesSlot: z.boolean().optional(),
  active: z.boolean().optional(),
});
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

/** Ajuste de estoque: entrada (positivo) ou perda/correção (negativo). */
export const stockAdjustSchema = z.object({
  delta: z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((n) => n !== 0, 'precisa ser diferente de zero'),
  reason: z.enum(['entrada', 'perda', 'correcao']),
});
export type StockAdjust = z.infer<typeof stockAdjustSchema>;

export const productQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: categorySchema.optional(),
  /** Só serviços: filtra pela linha (creche, hospedagem, transporte). */
  serviceLine: serviceLineSchema.optional(),
  lowStock: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type Product = {
  id: string;
  name: string;
  category: Category;
  price: number;
  cost: number;
  stock: number | null;
  minStock: number;
  durationMinutes: number | null;
  onlineBooking: boolean;
  /** Validado na entrada como um dos PERFORMER_ROLES. */
  performerRole: (typeof ROLES)[number] | null;
  /** Só serviços; null nos produtos de prateleira. */
  billingType: BillingType | null;
  serviceLine: ServiceLine | null;
  packageDays: number | null;
  validityDays: number | null;
  daysPerWeek: number | null;
  /** Conta vaga na linha (só serviços; false nos outros produtos). */
  occupiesSlot: boolean;
  active: boolean;
};

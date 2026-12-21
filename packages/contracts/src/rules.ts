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
};

/** Padrões provisórios: valem só enquanto a loja não salvou regra. */
export const DEFAULT_SHOP_RULES: Readonly<ShopRules> = {
  daycareSlots: 20,
  boardingSlots: 15,
  vanSeats: 10,
  overbookPercent: 110,
};

export const SHOP_RULES_RANGES = {
  daycareSlots: { min: 1, max: 500 },
  boardingSlots: { min: 0, max: 500 },
  vanSeats: { min: 0, max: 100 },
  overbookPercent: { min: 100, max: 200 },
} as const;

const range = (field: keyof typeof SHOP_RULES_RANGES) =>
  z.number().int().min(SHOP_RULES_RANGES[field].min).max(SHOP_RULES_RANGES[field].max);

/** Edição: o que não vier fica como está. */
export const shopRulesSchema = z
  .object({
    daycareSlots: range('daycareSlots'),
    boardingSlots: range('boardingSlots'),
    vanSeats: range('vanSeats'),
    overbookPercent: range('overbookPercent'),
  })
  .partial();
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

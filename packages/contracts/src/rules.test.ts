import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SHOP_RULES,
  needsSingle,
  overbookCeiling,
  overbookVerdict,
  PERMISSIONS,
  shopRulesSchema,
  weekPlanText,
} from './index.js';

describe('regras da creche', () => {
  it('traz os padrões provisórios', () => {
    expect(DEFAULT_SHOP_RULES).toEqual({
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
    });
  });

  it('PET-116: o encaixe na Agenda de vagas pode ser desligado', () => {
    expect(shopRulesSchema.parse({ overbookOnVagas: false })).toEqual({ overbookOnVagas: false });
  });

  it('regras de reserva: aceita vazio, limita o prazo e tira dia repetido', () => {
    expect(shopRulesSchema.safeParse({ responseHours: 0 }).success).toBe(false);
    expect(shopRulesSchema.safeParse({ responseHours: null, vanWeekdays: null }).success).toBe(true);
    expect(shopRulesSchema.safeParse({ vanWeekdays: [7] }).success).toBe(false);
    expect(shopRulesSchema.parse({ vanWeekdays: [5, 1, 5] }).vanWeekdays).toEqual([1, 5]);
    expect(shopRulesSchema.parse({ closedWeekdays: [0, 6, 0] }).closedWeekdays).toEqual([0, 6]);
    expect(shopRulesSchema.safeParse({ closedWeekdays: [7] }).success).toBe(false);
  });

  it('contador do mensal: o 4º dia de um plano de 3 é diária avulsa', () => {
    expect(weekPlanText({ used: 2, limit: 3 })).toBe('2 de 3 nesta semana');
    expect(needsSingle({ used: 2, limit: 3, dayIncluded: false })).toBe(false);
    expect(needsSingle({ used: 3, limit: 3, dayIncluded: false })).toBe(true);
    expect(needsSingle({ used: 3, limit: 3, dayIncluded: true })).toBe(false);
  });

  it('valida as faixas', () => {
    expect(shopRulesSchema.safeParse({ daycareSlots: 0 }).success).toBe(false);
    expect(shopRulesSchema.safeParse({ overbookPercent: 99 }).success).toBe(false);
    expect(shopRulesSchema.safeParse({ overbookPercent: 201 }).success).toBe(false);
    expect(shopRulesSchema.safeParse({ vanSeats: 101 }).success).toBe(false);
    expect(shopRulesSchema.safeParse({ boardingSlots: 0, vanSeats: 0 }).success).toBe(true);
    expect(shopRulesSchema.safeParse({ daycareSlots: 12.5 }).success).toBe(false);
  });

  it('calcula o teto arredondando para cima', () => {
    expect(overbookCeiling(20, 110)).toBe(22);
    expect(overbookCeiling(15, 110)).toBe(17);
    expect(overbookCeiling(20, 120)).toBe(24);
    expect(overbookCeiling(20, 100)).toBe(20);
  });

  it('creche 20 a 110%: 21 passa como encaixe, 23 barra', () => {
    expect(overbookVerdict(20, 20, 110)).toBe('ok');
    expect(overbookVerdict(21, 20, 110)).toBe('encaixe');
    expect(overbookVerdict(22, 20, 110)).toBe('encaixe');
    expect(overbookVerdict(23, 20, 110)).toBe('barrado');
  });

  it('cada linha usa o seu limite: creche barra em 22 e o hotel não é afetado', () => {
    expect(overbookVerdict(23, 20, 110)).toBe('barrado');
    expect(overbookVerdict(5, 15, 110)).toBe('ok');
  });

  it('o percentual de uma loja não muda o da outra', () => {
    expect(overbookVerdict(23, 20, 120)).toBe('encaixe');
    expect(overbookVerdict(23, 20, 110)).toBe('barrado');
  });

  it('só dono e gerente editam e encaixam', () => {
    expect(PERMISSIONS.manageShop).toEqual(['dono', 'gerente']);
    expect(PERMISSIONS.overbook).toEqual(['dono', 'gerente']);
  });
});

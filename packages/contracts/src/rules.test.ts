import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SHOP_RULES,
  overbookCeiling,
  overbookVerdict,
  PERMISSIONS,
  shopRulesSchema,
} from './index.js';

describe('regras da creche', () => {
  it('traz os padrões provisórios', () => {
    expect(DEFAULT_SHOP_RULES).toEqual({
      daycareSlots: 20,
      boardingSlots: 15,
      vanSeats: 10,
      overbookPercent: 110,
    });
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

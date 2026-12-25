import { describe, expect, it } from 'vitest';

import { ageInMonths, DEFAULT_SHOP_RULES, petSizeSchema, shopRulesSchema, turmaOf } from './index.js';

const TODAY = '2026-12-24';
const pet = (over: Partial<Parameters<typeof turmaOf>[0]> = {}) => ({
  birthDate: null,
  weightKg: null,
  size: null,
  ...over,
});

describe('turmas pelo porte e a idade', () => {
  it('pet sem peso, idade nem porte fica sem turma', () => {
    expect(turmaOf(pet(), TODAY)).toBeNull();
  });

  it('filhote até 12 meses, mesmo pesado', () => {
    expect(turmaOf(pet({ birthDate: '2026-02-01', weightKg: 25 }), TODAY)).toBe('filhotes');
    expect(turmaOf(pet({ birthDate: '2025-12-24' }), TODAY)).toBe('filhotes');
    expect(turmaOf(pet({ birthDate: '2025-11-23', weightKg: 8 }), TODAY)).toBe('pequenos');
  });

  it('pequeno até 10 kg, médio de 10 a 20 kg, grande acima de 20 kg', () => {
    expect(turmaOf(pet({ weightKg: 10 }), TODAY)).toBe('pequenos');
    expect(turmaOf(pet({ weightKg: 10.5 }), TODAY)).toBe('medios');
    expect(turmaOf(pet({ weightKg: 20 }), TODAY)).toBe('medios');
    expect(turmaOf(pet({ weightKg: 20.1 }), TODAY)).toBe('grandes');
  });

  it('o porte escolhido à mão manda sobre peso e idade', () => {
    expect(turmaOf(pet({ weightKg: 30, size: 'pequeno' }), TODAY)).toBe('pequenos');
    expect(turmaOf(pet({ birthDate: '2026-10-01', size: 'grande' }), TODAY)).toBe('grandes');
  });

  it('as faixas da creche valem no lugar das de partida', () => {
    const bands = { puppyMaxMonths: 6, smallMaxKg: 5, mediumMaxKg: 15 };
    expect(turmaOf(pet({ birthDate: '2026-02-01' }), TODAY, bands)).toBeNull();
    expect(turmaOf(pet({ weightKg: 8 }), TODAY, bands)).toBe('medios');
    expect(turmaOf(pet({ weightKg: 16 }), TODAY, bands)).toBe('grandes');
  });

  it('idade em meses completos e nascimento no futuro não conta', () => {
    expect(ageInMonths('2026-01-25', TODAY)).toBe(10);
    expect(ageInMonths('2027-01-01', TODAY)).toBeNull();
    expect(ageInMonths(null, TODAY)).toBeNull();
  });

  it('valores de partida das regras e lotação sem número', () => {
    expect(DEFAULT_SHOP_RULES.daycareSlots).toBe(25);
    expect(DEFAULT_SHOP_RULES.puppyMaxMonths).toBe(12);
    expect(DEFAULT_SHOP_RULES.smallMaxKg).toBe(10);
    expect(DEFAULT_SHOP_RULES.mediumMaxKg).toBe(20);
    expect(DEFAULT_SHOP_RULES.turmaSlotsGrandes).toBeNull();
  });

  it('valida as regras das turmas', () => {
    expect(shopRulesSchema.safeParse({ turmaSlotsFilhotes: null, turmaSlotsGrandes: 7 }).success).toBe(true);
    expect(shopRulesSchema.safeParse({ turmaSlotsMedios: -1 }).success).toBe(false);
    expect(shopRulesSchema.safeParse({ smallMaxKg: 20, mediumMaxKg: 10 }).success).toBe(false);
    expect(petSizeSchema.safeParse({}).success).toBe(false);
    expect(petSizeSchema.safeParse({ weightKg: 12.5 }).success).toBe(true);
    expect(petSizeSchema.safeParse({ size: 'medio' }).success).toBe(true);
    expect(petSizeSchema.safeParse({ weightKg: 500 }).success).toBe(false);
  });
});

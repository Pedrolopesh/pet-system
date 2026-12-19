import { productInputSchema } from '@petsystem/contracts';
import { describe, expect, it } from 'vitest';

import { SAMPLE_PRODUCTS } from './catalog-data.js';

describe('catálogo de exemplo', () => {
  it('todo item passa no contrato de produto', () => {
    for (const p of SAMPLE_PRODUCTS) {
      const r = productInputSchema.safeParse({
        name: p.name,
        category: p.category,
        price: p.price,
        cost: p.cost,
        stock: p.stock,
        minStock: p.minStock,
        durationMinutes: p.durationMinutes ?? null,
        billingType: p.billingType,
        serviceLine: p.serviceLine,
        packageDays: p.packageDays ?? null,
        validityDays: p.validityDays ?? null,
        daysPerWeek: p.daysPerWeek ?? null,
        occupiesSlot: p.occupiesSlot ?? false,
      });
      expect(r.success, p.name).toBe(true);
    }
  });

  it('diária, meia diária, pacote, mensal e pernoite ocupam vaga; banho, tosa, consulta e vacina não', () => {
    const withSlot = SAMPLE_PRODUCTS.filter((p) => p.occupiesSlot).map((p) => p.name);
    expect(withSlot.sort()).toEqual(
      [
        'Diária de Creche',
        'Meia Diária de Creche',
        'Mensal Creche 3x por Semana',
        'Mensal Creche 5x por Semana',
        'Pacote 10 Diárias de Creche',
        'Pernoite no Hotel',
      ].sort(),
    );
  });

  it('a creche tem pacote, mensal 3x e 5x, pernoite e transporte', () => {
    const creche = SAMPLE_PRODUCTS.filter((p) => p.business === 'creche');
    expect(creche.find((p) => p.billingType === 'pacote')).toMatchObject({ packageDays: 10 });
    expect(
      creche
        .filter((p) => p.billingType === 'mensal')
        .map((p) => p.daysPerWeek)
        .sort(),
    ).toEqual([3, 5]);
    expect(creche.find((p) => p.billingType === 'pernoite')?.serviceLine).toBe('hospedagem');
    expect(creche.find((p) => p.billingType === 'transporte')?.serviceLine).toBe('transporte');
    // A diária e a meia diária seguem como diária na linha creche (padrão).
    for (const name of ['Diária de Creche', 'Meia Diária de Creche']) {
      const p = creche.find((x) => x.name === name)!;
      expect(p.billingType ?? 'diaria').toBe('diaria');
      expect(p.serviceLine ?? 'creche').toBe('creche');
    }
  });
});

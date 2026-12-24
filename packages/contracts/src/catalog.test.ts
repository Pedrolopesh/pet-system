import { describe, expect, it } from 'vitest';

import { productInputSchema, productQuerySchema, serviceBillingIssues, validityDaysOf } from './index.js';

const service = { name: 'Serviço', category: 'servico', price: 8000, cost: 0, stock: null } as const;
const paths = (body: Record<string, unknown>) => {
  const r = productInputSchema.safeParse(body);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
};

describe('forma de cobrança dos serviços', () => {
  it('aceita os cinco serviços do critério de aceite', () => {
    const ok = [
      { ...service, name: 'Diária', billingType: 'diaria', serviceLine: 'creche' },
      {
        ...service,
        name: 'Pacote 10 diárias',
        price: 70000,
        billingType: 'pacote',
        packageDays: 10,
        validityDays: 60,
      },
      { ...service, name: 'Mensal 3x', price: 90000, billingType: 'mensal', daysPerWeek: 3 },
      { ...service, name: 'Pernoite', billingType: 'pernoite', serviceLine: 'hospedagem' },
      { ...service, name: 'Transporte', billingType: 'transporte', serviceLine: 'transporte' },
    ];
    for (const body of ok) expect(paths(body)).toEqual([]);
  });

  it('serviço sem forma de cobrança conta como diária (os antigos seguem válidos)', () => {
    const r = productInputSchema.parse(service);
    expect(r.billingType).toBeUndefined();
    expect(r.packageDays).toBeNull();
    expect(serviceBillingIssues(r)).toEqual([]);
  });

  it('pacote exige diárias no pacote (1 ou mais)', () => {
    expect(paths({ ...service, billingType: 'pacote' })).toEqual(['packageDays']);
    expect(paths({ ...service, billingType: 'pacote', packageDays: 0 })).toEqual(['packageDays']);
    expect(paths({ ...service, billingType: 'pacote', packageDays: 1.5 })).toEqual([
      'packageDays',
    ]);
    expect(paths({ ...service, billingType: 'pacote', packageDays: 1 })).toEqual([]);
  });

  it('PET-116: o mensal vale 30 dias quando vazio; o pacote vazio segue sem prazo', () => {
    expect(validityDaysOf('mensal', null)).toBe(30);
    expect(validityDaysOf('mensal', 45)).toBe(45);
    expect(validityDaysOf('pacote', null)).toBeNull();
    expect(validityDaysOf('pacote', 60)).toBe(60);
  });

  it('validade é opcional, inteira >= 1 e só vale para pacote e mensal', () => {
    const pacote = { ...service, billingType: 'pacote', packageDays: 10 };
    expect(paths({ ...pacote, validityDays: null })).toEqual([]);
    expect(paths({ ...pacote, validityDays: 0 })).toEqual(['validityDays']);
    expect(paths({ ...service, billingType: 'diaria', validityDays: 30 })).toEqual([
      'validityDays',
    ]);
    expect(paths({ ...service, billingType: 'mensal', validityDays: 45 })).toEqual([]);
    expect(paths({ ...service, billingType: 'mensal', validityDays: 0 })).toEqual(['validityDays']);
  });

  it('dias por semana vão de 1 a 7 e só valem para mensal', () => {
    const mensal = { ...service, billingType: 'mensal' };
    expect(paths(mensal)).toEqual([]);
    expect(paths({ ...mensal, daysPerWeek: 1 })).toEqual([]);
    expect(paths({ ...mensal, daysPerWeek: 7 })).toEqual([]);
    expect(paths({ ...mensal, daysPerWeek: 8 })).toEqual(['daysPerWeek']);
    expect(paths({ ...mensal, daysPerWeek: 0 })).toEqual(['daysPerWeek']);
    expect(paths({ ...service, billingType: 'pacote', packageDays: 5, daysPerWeek: 3 })).toEqual([
      'daysPerWeek',
    ]);
  });

  it('diárias no pacote ficam vazias fora do pacote', () => {
    expect(paths({ ...service, billingType: 'mensal', packageDays: 10 })).toEqual([
      'packageDays',
    ]);
  });

  it('forma de cobrança e linha só valem para serviços', () => {
    const racao = { name: 'Ração', category: 'racao', price: 100, cost: 50, stock: 1 } as const;
    expect(paths(racao)).toEqual([]);
    expect(paths({ ...racao, billingType: 'diaria' })).toEqual(['billingType']);
    expect(paths({ ...racao, serviceLine: 'creche' })).toEqual(['serviceLine']);
    expect(paths({ ...racao, packageDays: 3 })).toEqual(['packageDays']);
  });

  it('recusa forma de cobrança ou linha desconhecida', () => {
    expect(paths({ ...service, billingType: 'semanal' })).toEqual(['billingType']);
    expect(paths({ ...service, serviceLine: 'banho' })).toEqual(['serviceLine']);
  });

  it('listagem filtra pela linha', () => {
    expect(productQuerySchema.parse({ serviceLine: 'hospedagem' }).serviceLine).toBe('hospedagem');
    expect(productQuerySchema.safeParse({ serviceLine: 'x' }).success).toBe(false);
  });
});

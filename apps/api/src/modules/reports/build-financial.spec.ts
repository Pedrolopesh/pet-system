import { describe, expect, it } from 'vitest';

import { buildFinancial, periodDays } from './build-financial.js';

const TZ = 'America/Sao_Paulo';
const END = new Date('2026-12-10T15:00:00Z');

const sale = (at: string, total: number, cost: number, items: { productId: string; qty: number; unitPrice: number }[]) => ({
  at: new Date(at),
  total,
  cost,
  items,
});

const LINES = new Map([
  ['id-creche', 'creche'],
  ['id-hosp', 'hospedagem'],
  ['id-transp', 'transporte'],
] as const);

describe('buildFinancial', () => {
  it('agrupa a receita por linha e soma as linhas no total', () => {
    const r = buildFinancial({
      sales: [
        sale('2026-12-05T12:00:00Z', 10_000, 4_000, [
          { productId: 'id-creche', qty: 1, unitPrice: 8_000 },
          { productId: 'id-racao', qty: 1, unitPrice: 2_000 },
        ]),
        sale('2026-12-06T12:00:00Z', 5_000, 1_000, [
          { productId: 'id-transp', qty: 1, unitPrice: 3_000 },
          { productId: 'id-hosp', qty: 1, unitPrice: 2_000 },
        ]),
      ],
      lineByProduct: LINES,
      period: '7',
      from: new Date('2026-12-04T00:00:00Z'),
      end: END,
      timeZone: TZ,
    });
    const byLine = Object.fromEntries(r.lines.map((l) => [l.line, l.revenue]));
    expect(byLine.creche).toBe(8_000);
    expect(byLine.hospedagem).toBe(2_000);
    expect(byLine.transporte).toBe(3_000);
    expect(byLine.venda).toBe(2_000);
    expect(r.lines.reduce((s, l) => s + l.revenue, 0)).toBe(r.revenue);
    expect(r.revenue).toBe(15_000);
    expect(r.cost).toBe(5_000);
    expect(r.grossProfit).toBe(10_000);
  });

  it('reparte o desconto da venda entre os itens na proporção do valor', () => {
    // Subtotal 10_000, desconto 5_000: a creche (8_000) leva 4_000 e a venda avulsa (2_000) leva 1_000.
    const r = buildFinancial({
      sales: [sale('2026-12-05T12:00:00Z', 5_000, 0, [
        { productId: 'id-creche', qty: 1, unitPrice: 8_000 },
        { productId: 'id-ração', qty: 1, unitPrice: 2_000 },
      ])],
      lineByProduct: LINES,
      period: '7',
      from: new Date('2026-12-04T00:00:00Z'),
      end: END,
      timeZone: TZ,
    });
    const byLine = Object.fromEntries(r.lines.map((l) => [l.line, l.revenue]));
    expect(byLine.creche).toBe(4_000);
    expect(byLine.venda).toBe(1_000);
  });

  it('arredonda o rateio por maiores restos para as linhas somarem a receita', () => {
    const r = buildFinancial({
      sales: [sale('2026-12-05T12:00:00Z', 10_000, 0, [
        { productId: 'id-creche', qty: 1, unitPrice: 1_000 },
        { productId: 'id-racao', qty: 1, unitPrice: 1_000 },
        { productId: 'id-transp', qty: 1, unitPrice: 1_000 },
      ])],
      lineByProduct: LINES,
      period: '7',
      from: new Date('2026-12-04T00:00:00Z'),
      end: END,
      timeZone: TZ,
    });
    const byLine = Object.fromEntries(r.lines.map((l) => [l.line, l.revenue]));
    expect(byLine).toEqual({ creche: 3_334, venda: 3_333, transporte: 3_333 });
    expect(r.lines.reduce((s, l) => s + l.revenue, 0)).toBe(r.revenue);
    expect(r.revenue).toBe(10_000);
  });

  it('produto sem linha ou apagado cai no grupo venda, fora das três linhas', () => {
    const r = buildFinancial({
      sales: [sale('2026-12-05T12:00:00Z', 3_000, 0, [{ productId: 'id-x', qty: 1, unitPrice: 3_000 }])],
      lineByProduct: LINES,
      period: '7',
      from: new Date('2026-12-04T00:00:00Z'),
      end: END,
      timeZone: TZ,
    });
    expect(r.lines).toEqual([{ line: 'venda', revenue: 3_000 }]);
  });

  it('coloca zero nos dias sem venda e um ponto por dia do período', () => {
    const r = buildFinancial({
      sales: [sale('2026-12-10T12:00:00Z', 1_000, 0, [{ productId: 'id-creche', qty: 1, unitPrice: 1_000 }])],
      lineByProduct: LINES,
      period: '7',
      from: new Date('2026-12-04T00:00:00Z'),
      end: END,
      timeZone: TZ,
    });
    expect(r.byDay).toHaveLength(7);
    expect(r.byDay.filter((d) => d.revenue === 0)).toHaveLength(6);
    expect(r.byDay.at(-1)).toMatchObject({ revenue: 1_000, sales: 1 });
  });

  it('o mês conta do dia 1 até hoje', () => {
    expect(periodDays('mes', TZ, END)).toBe(10);
    expect(periodDays('30', TZ, END)).toBe(30);
  });
});

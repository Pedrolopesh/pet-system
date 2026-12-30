import type { Financial, FinancialLine, ServiceLine } from '@petsystem/contracts';

import { lastDays, localDay } from '../../common/time.js';
import { allocateProportionally } from './allocate.js';

export type FinancialSale = {
  at: Date;
  total: number;
  cost: number;
  items: { productId: string; qty: number; unitPrice: number }[];
};

/**
 * Financeiro do período a partir das vendas (função pura). A receita de cada venda (já com
 * desconto abatido) é repartida entre os itens na proporção do valor de cada um — igual ao
 * relatório — e agrupada pela linha do serviço do produto. Produto sem linha (venda avulsa,
 * apagado ou de prateleira) cai no grupo 'venda', fora das três linhas.
 */
export function buildFinancial(input: {
  sales: FinancialSale[];
  /** Linha de cada serviço da loja (service_line do PET-3). */
  lineByProduct: Map<string, ServiceLine>;
  period: Financial['period'];
  from: Date;
  end: Date;
  timeZone: string;
}): Financial {
  const { sales, lineByProduct, period, from, end, timeZone } = input;
  const lines = new Map<FinancialLine, number>();

  for (const s of sales) {
    // O desconto da venda é dividido entre os itens na proporção do valor de cada um,
    // usando maiores restos para que as cotas somem exatamente o total da venda.
    const values = allocateProportionally(
      s.items.map((i) => i.unitPrice * i.qty),
      s.total,
    );
    s.items.forEach((i, index) => {
      const line: FinancialLine = lineByProduct.get(i.productId) ?? 'venda';
      lines.set(line, (lines.get(line) ?? 0) + (values[index] ?? 0));
    });
  }

  const revenue = sales.reduce((sum, s) => sum + s.total, 0);
  const cost = sales.reduce((sum, s) => sum + s.cost, 0);
  const points = new Map<string, { day: string; revenue: number; sales: number }>(
    lastDays(end, periodDays(period, timeZone, end), timeZone).map(
      (day) => [day, { day, revenue: 0, sales: 0 }],
    ),
  );
  for (const s of sales) {
    const point = points.get(localDay(s.at, timeZone));
    if (!point) continue;
    point.revenue += s.total;
    point.sales += 1;
  }
  return {
    period,
    from: from.toISOString(),
    to: end.toISOString(),
    lines: [...lines.entries()].map(([line, lineRevenue]) => ({ line, revenue: lineRevenue })),
    revenue,
    cost,
    grossProfit: revenue - cost,
    byDay: [...points.values()],
  };
}

/** Quantidade de dias locais do período: 7, 30 ou 90; 'mes' conta do dia 1 até hoje. */
export function periodDays(period: Financial['period'], timeZone: string, end: Date): number {
  if (period !== 'mes') return Number(period);
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone, day: '2-digit' }).format(end));
}

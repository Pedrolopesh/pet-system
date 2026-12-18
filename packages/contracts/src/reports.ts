import { z } from 'zod';

import type { Category, ServiceLine } from './catalog.js';
import type { Payment, Sale } from './sales.js';

export const reportQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((d) => [7, 30, 90].includes(d), '7, 30 ou 90')
    .default(30),
});

export type DayPoint = { day: string; revenue: number; sales: number };

export type Report = {
  days: number;
  from: string;
  to: string;
  revenue: number;
  sales: number;
  averageTicket: number;
  /** Lucro bruto: preço − custo dos itens vendidos, menos descontos. */
  grossProfit: number;
  /** Variação da receita em relação ao período anterior, em pontos percentuais (null sem base). */
  revenueChange: number | null;
  byDay: DayPoint[];
  topProducts: { productId: string; name: string; qty: number; revenue: number }[];
  byCategory: { category: Category; revenue: number }[];
  byPayment: { payment: Payment; revenue: number; sales: number }[];
  byEmployee: { employeeId: string; name: string; revenue: number; sales: number }[];
};

/** Períodos do financeiro: 7, 30 ou 90 dias, ou o mês corrente (dia 1 até hoje). */
export const FINANCIAL_PERIODS = ['7', '30', '90', 'mes'] as const;
export type FinancialPeriod = (typeof FINANCIAL_PERIODS)[number];

export const financialQuerySchema = z.object({
  period: z.enum(FINANCIAL_PERIODS).default('30'),
});

/** Linha do financeiro: as três de serviço (PET-3) mais venda avulsa (produto sem linha). */
export const FINANCIAL_LINES = ['creche', 'hospedagem', 'transporte', 'venda'] as const;
export type FinancialLine = ServiceLine | 'venda';

/** Financeiro por linha de serviço (PET-11). Sem despesas lançáveis nesta versão. */
export type Financial = {
  period: FinancialPeriod;
  from: string;
  to: string;
  /** Receita por linha; a soma bate com `revenue`. Linhas sem venda não aparecem. */
  lines: { line: FinancialLine; revenue: number }[];
  /** Receita do período já com descontos abatidos (igual ao relatório). */
  revenue: number;
  /** Custo dos itens vendidos registrado na venda. */
  cost: number;
  /** Receita − custo dos itens vendidos (não é o resultado real: não há despesas). */
  grossProfit: number;
  /** Receita por dia local do período, com zero nos dias sem venda. */
  byDay: DayPoint[];
};

export type Dashboard = {
  today: { revenue: number; sales: number };
  month: { revenue: number; sales: number; averageTicket: number };
  clients: number;
  lowStock: { id: string; name: string; stock: number; minStock: number }[];
  last14Days: DayPoint[];
  recentSales: Sale[];
};

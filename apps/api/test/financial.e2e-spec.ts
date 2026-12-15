import type { AuthResponse, Financial, InviteLink, Product } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

// PET-11: financeiro por linha de serviço (creche, hospedagem, transporte) mais vendas avulsas.

let ctx: Ctx;
let owner: AuthResponse;
let manager: AuthResponse;
let attendant: AuthResponse;

const member = async (role: 'gerente' | 'atendente'): Promise<AuthResponse> => {
  const link: InviteLink = (
    await ctx
      .http()
      .post('/v1/account/invites')
      .set(...bearer(owner))
      .send({ role })
      .expect(201)
  ).body;
  return (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: link.token, name: 'Pessoa', email: uniqueEmail(role), password: PASSWORD })
      .expect(201)
  ).body;
};

const createService = async (name: string, serviceLine: string, price: number, cost: number) =>
  (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name, category: 'servico', price, cost, stock: null, serviceLine })
      .expect(201)
  ).body as Product;

const sell = async (
  items: { productId: string; qty: number }[],
  discount = 0,
): Promise<unknown> => {
  // employeeId vem da equipe da loja (o usuário atendente não é um profissional).
  const employees: { id: string }[] = await ctx
    .http()
    .get('/v1/employees')
    .set(...bearer(owner))
    .expect(200)
    .then((r) => r.body);
  return ctx
    .http()
    .post('/v1/sales')
    .set(...bearer(attendant))
    .send({ items, discount, employeeId: employees[0]!.id, payment: 'pix', appointmentIds: [] })
    .expect(201);
};

const financial = (session: AuthResponse, period: string) =>
  ctx.http().get(`/v1/financial?period=${period}`).set(...bearer(session));

const byLine = (r: Financial) => Object.fromEntries(r.lines.map((l) => [l.line, l.revenue]));

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  manager = await member('gerente');
  attendant = await member('atendente');
  const creche = await createService('Diária creche', 'creche', 8_000, 2_000);
  const hosp = await createService('Pernoite', 'hospedagem', 5_000, 1_000);
  const transp = await createService('Transporte', 'transporte', 3_000, 500);
  const racao = await ctx
    .http()
    .post('/v1/products')
    .set(...bearer(owner))
    .send({ name: 'Ração', category: 'racao', price: 2_000, cost: 800, stock: 100, minStock: 5 })
    .expect(201)
    .then((r) => r.body as Product);

  await sell([{ productId: creche.id, qty: 1 }, { productId: racao.id, qty: 1 }]);
  await sell([{ productId: hosp.id, qty: 1 }, { productId: transp.id, qty: 1 }], 1_000);

  // Venda fora do período (90 dias atrás): não pode entrar em nenhum resultado.
  const old = new Date(ctx.clock.now().getTime() - 95 * 86_400_000);
  await ctx.prisma.sale.updateMany({ where: { shopId: owner.shop.id, number: 1 }, data: { at: old } });
});
afterAll(async () => ctx.app.close());

describe('financeiro por linha de serviço', () => {
  it('dono e gerente veem; atendente recebe 403', async () => {
    await financial(owner, '30').expect(200);
    await financial(manager, '30').expect(200);
    await financial(attendant, '30').expect(403);
  });

  it('agrupa por linha, soma no total e calcula o lucro bruto (creche 30 dias)', async () => {
    const res = await financial(owner, '30').expect(200);
    const r = res.body as Financial;
    const lines = byLine(r);
    // Venda 1: creche 8_000 + ração 2_000 (venda avulsa). Venda 2 com desconto 1_000:
    // subtotal 8_000 → hospedagem 5_000 leva 4_687, transporte 3_000 leva 2_813 (rateio).
    expect(lines.creche).toBe(8_000);
    expect(lines.venda).toBe(2_000);
    expect(lines.hospedagem! + lines.transporte!).toBe(7_500);
    expect(r.revenue).toBe(17_000);
    expect(r.lines.reduce((s, l) => s + l.revenue, 0)).toBe(r.revenue);
    expect(r.cost).toBe(4_300);
    expect(r.grossProfit).toBe(r.revenue - r.cost);
  });

  it('aceita os períodos 7, 30, 90 e mes; recusa outros', async () => {
    for (const period of ['7', '30', '90', 'mes']) {
      const res = await financial(owner, period).expect(200);
      expect((res.body as Financial).byDay.length).toBeGreaterThan(0);
    }
    await financial(owner, '12').expect(400);
  });

  it('o mês conta do dia 1 e traz zero nos dias sem venda', async () => {
    const res = await financial(owner, 'mes').expect(200);
    const r = res.body as Financial;
    expect(r.revenue).toBe(17_000);
    expect(r.byDay.filter((d) => d.revenue === 0).length).toBe(r.byDay.length - 2);
    expect(r.byDay.reduce((s, d) => s + d.revenue, 0)).toBe(r.revenue);
  });
});

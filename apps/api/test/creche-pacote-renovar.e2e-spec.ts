import type { AuthResponse, Pacotes, SellPackageResult } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let other: AuthResponse;
let pacote: string;
let mel: string;

const http = () => ctx.http();

const svc = (who: AuthResponse, body: Record<string, unknown>) =>
  http()
    .post('/v1/products')
    .set(...bearer(who))
    .send({
      category: 'servico',
      cost: 0,
      stock: null,
      durationMinutes: 540,
      serviceLine: 'creche',
      ...body,
    })
    .expect(201)
    .then((r) => r.body.id as string);

const sell = (who: AuthResponse, body: Record<string, unknown>) =>
  http()
    .post('/v1/creche/pacotes/vender')
    .set(...bearer(who))
    .send(body);

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  other = await signup(ctx);
  await svc(owner, { name: 'Diária', price: 9500, billingType: 'diaria', occupiesSlot: true });
  pacote = await svc(owner, {
    name: '10 diárias',
    price: 80000,
    billingType: 'pacote',
    packageDays: 10,
    validityDays: 60,
  });
  mel = (
    await http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name: 'Marina Costa', pets: [{ name: 'Mel', species: 'cao' }] })
      .expect(201)
  ).body.pets[0].id;
});
afterAll(async () => ctx.app.close());

describe('Vender e renovar pacote (PET-183, 07b)', () => {
  it('vende 10 diárias "Já pagou": saldo anterior + 10 e a validade vem do tipo', async () => {
    const r = (await sell(owner, { petId: mel, productId: pacote, paymentStatus: 'pago' }).expect(201))
      .body as SellPackageResult;
    expect(r).toMatchObject({ petName: 'Mel', previous: 0, available: 10 });
    const days = Math.round(
      (new Date(`${r.expiresAt}T12:00:00Z`).getTime() - ctx.clock.now().getTime()) / 86_400_000,
    );
    expect(days).toBeGreaterThanOrEqual(59);
    expect(days).toBeLessThanOrEqual(61);
    const row = await ctx.prisma.packagePurchase.findFirstOrThrow({ where: { saleId: r.saleId } });
    expect(row).toMatchObject({ daysBought: 10, paymentStatus: 'pago', petId: mel });
  });

  it('renovar depois de 4 usos soma ao saldo (6 + 10 = 16) com um registro novo e sem duplicar o tipo', async () => {
    await ctx.prisma.packagePurchase.updateMany({ where: { petId: mel }, data: { daysUsed: 4 } });
    const before = (await http().get('/v1/creche/pacotes').set(...bearer(owner)).expect(200))
      .body as Pacotes;
    const r = (await sell(owner, { petId: mel, productId: pacote }).expect(201))
      .body as SellPackageResult;
    expect(r).toMatchObject({ previous: 6, available: 16 });
    expect(await ctx.prisma.packagePurchase.count({ where: { petId: mel } })).toBe(2);
    const after = (await http().get('/v1/creche/pacotes').set(...bearer(owner)).expect(200))
      .body as Pacotes;
    expect(after.types).toHaveLength(before.types.length);
    expect(after.balances.find((b) => b.petName === 'Mel')).toMatchObject({ left: 16 });
  });

  it('"A receber" também soma ao saldo, só anota e não muda o valor da venda', async () => {
    const r = (
      await sell(owner, { petId: mel, productId: pacote, paymentStatus: 'a_receber' }).expect(201)
    ).body as SellPackageResult;
    expect(r).toMatchObject({ previous: 16, available: 26 });
    const row = await ctx.prisma.packagePurchase.findFirstOrThrow({ where: { saleId: r.saleId } });
    expect(row.paymentStatus).toBe('a_receber');
    const sale = await ctx.prisma.sale.findUniqueOrThrow({ where: { id: r.saleId } });
    expect(sale.total).toBe(80000);
  });

  it('cada loja só vê os pacotes e os tipos dela e não vende para pet de outra', async () => {
    const view = (await http().get('/v1/creche/pacotes').set(...bearer(other)).expect(200))
      .body as Pacotes;
    expect(view.types).toEqual([]);
    expect(view.balances).toEqual([]);
    await sell(other, { petId: mel, productId: pacote }).expect(404);
  });
});

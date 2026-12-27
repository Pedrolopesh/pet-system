import type { AuthResponse } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

/** PET-153: o sistema recusa dado que gera prejuízo ou registro errado, e diz o que fazer. */
let ctx: Ctx;
let owner: AuthResponse;
let diaria: string;
let pacote: string;
let today: string;

const http = (method: 'get' | 'post' | 'patch', path: string, body?: Record<string, unknown>) => {
  const r = ctx.http()[method](`/v1${path}`).set(...bearer(owner));
  return body ? r.send(body) : r;
};

const svc = (body: Record<string, unknown>) =>
  http('post', '/products', {
    category: 'servico',
    cost: 0,
    stock: null,
    durationMinutes: 540,
    ...body,
  });

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  diaria = (
    await svc({
      name: 'Diária',
      price: 9500,
      billingType: 'diaria',
      serviceLine: 'creche',
      occupiesSlot: true,
    }).expect(201)
  ).body.id;
  pacote = (
    await svc({
      name: 'Pacote 4',
      price: 30000,
      billingType: 'pacote',
      serviceLine: 'creche',
      packageDays: 4,
      validityDays: 60,
    }).expect(201)
  ).body.id;
  await http('patch', '/capacity/settings', { daycareCapacity: 10 }).expect(200);
  today = (await http('get', '/creche/hoje').expect(200)).body.today;
});
afterAll(async () => ctx.app.close());

const tutor = async (name: string, pet: string) => {
  const c = await http('post', '/clients', { name, pets: [{ name: pet, species: 'cao' }] }).expect(
    201,
  );
  return { client: c.body.id as string, pet: c.body.pets[0].id as string };
};

const book = (c: { client: string; pet: string }, hour = 9, day = today) =>
  http('post', '/appointments', {
    clientId: c.client,
    petId: c.pet,
    serviceId: diaria,
    employeeId: null,
    startsAt: `${day}T${String(hour).padStart(2, '0')}:00:00-03:00`,
  });

describe('preço zero (PET-153)', () => {
  it('serviço novo com preço 0 é recusado com a orientação', async () => {
    const r = await svc({ name: 'Grátis', price: 0, billingType: 'diaria' }).expect(400);
    expect(JSON.stringify(r.body)).toMatch(/maior que R\$ 0,00/);
  });

  it('serviço ativo não aceita ser editado para 0; desativado, sim', async () => {
    const r = await http('patch', `/products/${pacote}`, { price: 0 }).expect(400);
    expect(r.body.message).toMatch(/maior que R\$ 0,00/);
    const still = (await http('get', '/products').expect(200)).body.find(
      (p: { id: string }) => p.id === pacote,
    );
    expect(still.price).toBe(30000);
  });

  it('vender pacote: valor apagado ou 0 só passa como cortesia confirmada', async () => {
    const t = await tutor('Marina', 'Thor');
    const sell = (b: Record<string, unknown>) =>
      http('post', '/creche/pacotes/vender', { petId: t.pet, productId: pacote, ...b });
    const zero = await sell({ price: 0 }).expect(400);
    expect(zero.body.message).toMatch(/Cortesia/);
    await sell({ price: 0, courtesy: false }).expect(400);
    await sell({ price: 100, courtesy: true }).expect(400);
    await sell({ price: null, courtesy: true }).expect(201);
    const sales = (await http('get', '/sales').expect(200)).body.items as { total: number }[];
    expect(sales).toHaveLength(1);
    expect(sales[0]!.total).toBe(0);
  });
});

describe('hora informada à mão (PET-153)', () => {
  it('entrada, pronto e saída não aceitam hora futura nem saída antes da entrada', async () => {
    const t = await tutor('Ana', 'Luna');
    const id = (await book(t, 9).expect(201)).body.id as string;
    const bringer = { kind: 'tutor', name: 'Ana' };
    // O relógio de teste marca 12:00 no fuso da loja.
    const future = await http('post', '/creche/entrada', {
      petId: t.pet,
      appointmentId: id,
      bringer,
      billing: 'avulsa',
      time: '22:00',
    }).expect(400);
    expect(future.body.message).toMatch(/ainda não chegou \(agora são 12:00\)/);
    await http('post', '/creche/entrada', {
      petId: t.pet,
      appointmentId: id,
      bringer,
      billing: 'avulsa',
      time: '10:30',
    }).expect(201);
    await http('post', '/creche/pronto', { appointmentId: id, time: '23:50' }).expect(400);
    await http('post', '/creche/pronto', { appointmentId: id, time: '10:00' }).expect(400);
    const out = { appointmentId: id, pickup: { kind: 'tutor', name: 'Ana' } };
    const late = await http('post', '/creche/saida', { ...out, time: '23:59' }).expect(400);
    expect(late.body.message).toMatch(/ainda não chegou/);
    const before = await http('post', '/creche/saida', { ...out, time: '10:00' }).expect(400);
    expect(before.body.message).toMatch(/antes da entrada/);
    await http('post', '/creche/saida', { ...out, time: '11:45' }).expect(201);
  });
});

describe('diária em dobro e remarcar (PET-153)', () => {
  it('a segunda diária de creche do mesmo pet no mesmo dia é recusada na Agenda', async () => {
    const t = await tutor('Rafa', 'Mel');
    await book(t, 9).expect(201);
    const second = await book(t, 13).expect(409);
    expect(second.body.message).toMatch(/já tem diária de creche nesse dia/);
  });

  it('remarcar fora do horário de funcionamento é recusado', async () => {
    const t = await tutor('Bia', 'Bob');
    const id = (await book(t, 9).expect(201)).body.id as string;
    const late = await http('patch', `/appointments/${id}`, {
      startsAt: `${today}T22:00:00-03:00`,
    }).expect(400);
    expect(late.body.message).toMatch(/funciona das 08:00 às 19:00/);
    await http('patch', `/appointments/${id}`, { startsAt: `${today}T10:00:00-03:00` }).expect(200);
  });
});

describe('limites, nascimento, recusa e vendas (PET-153)', () => {
  it('tirar o limite ou zerar pede confirmação; com ela, salva', async () => {
    const empty = await http('patch', '/capacity/settings', { daycareCapacity: null }).expect(409);
    expect(empty.body.code).toBe('CONFIRM_REQUIRED');
    await http('patch', '/capacity/settings', { daycareCapacity: 0 }).expect(409);
    expect((await http('get', '/capacity/settings').expect(200)).body.daycareCapacity).toBe(10);
    await http('patch', '/capacity/settings', { daycareCapacity: 12 }).expect(200);
    await http('patch', '/capacity/settings', { daycareCapacity: null, confirm: true }).expect(200);
    await http('patch', '/capacity/settings', { daycareCapacity: 10 }).expect(200);
  });

  it('nascimento no futuro é recusado', async () => {
    const t = await tutor('Cris', 'Pipoca');
    const r = await http('patch', `/pets/${t.pet}/health`, {
      birthDate: '2030-05-01',
    }).expect(400);
    expect(r.body.message).toMatch(/ainda não chegou/);
    await http('patch', `/pets/${t.pet}/health`, { birthDate: '2024-05-01' }).expect(200);
  });

  it('recusar pedido exige motivo', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const r = await http('post', `/creche/pedidos/${id}/recusar`, { reason: '   ' }).expect(400);
    expect(JSON.stringify(r.body)).toMatch(/motivo da recusa/);
    await http('post', `/creche/pedidos/${id}/recusar`, {}).expect(400);
  });

  it('o filtro Hoje de Vendas não traz o dia anterior', async () => {
    const t = await tutor('Dani', 'Rex');
    const employee = (await http('post', '/employees', { name: 'Caio', role: 'atendente' }).expect(201))
      .body.id as string;
    const prod = (
      await http('post', '/products', {
        category: 'racao',
        name: 'Ração',
        price: 5000,
        cost: 2000,
        stock: 10,
      }).expect(201)
    ).body.id as string;
    await http('post', '/sales', {
      items: [{ productId: prod, qty: 1 }],
      employeeId: employee,
      clientId: t.client,
      payment: 'pix',
    }).expect(201);
    // Ontem às 20:00 no fuso da loja: a venda cai no dia anterior à de hoje.
    const sale = (await http('get', '/sales?days=1').expect(200)).body.items[0];
    expect(sale).toBeDefined();
    ctx.clock.set(new Date(Date.parse(`${today}T12:00:00-03:00`) + 24 * 3_600_000).toISOString());
    expect((await http('get', '/sales?days=1').expect(200)).body.items).toHaveLength(0);
    expect((await http('get', '/sales?days=7').expect(200)).body.items).toHaveLength(2);
  });
});

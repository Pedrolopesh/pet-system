import type { AuthResponse, Page, PetBalance, Product, Sale } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

// PET-44: compra de pacote ou mensal de um pet, com vencimento gravado e saldo baixado no atendimento.

type Balance = PetBalance | null;

let ctx: Ctx;
let owner: AuthResponse;
let employee: string;
let pacote: Product;
let mensal: Product;
let avulsa: Product;
let pacoteSemValidade: Product;
let luna: { client: string; pet: string };

const service = (body: Record<string, unknown>) => ({
  category: 'servico',
  cost: 0,
  stock: null,
  durationMinutes: 60,
  ...body,
});

const createService = (body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/products')
    .set(...bearer(owner))
    .send(service(body))
    .then((r) => {
      expect(r.status).toBe(201);
      return r.body as Product;
    });

const createClient = async (
  name: string,
  pets: string[],
): Promise<{ client: string; pet: string }> => {
  const c = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name, pets: pets.map((pet) => ({ name: pet, species: 'cao' })) })
    .expect(201);
  return { client: c.body.id, pet: c.body.pets[0].id };
};

/** Agenda uma diária avulsa para o pet num dia. */
const book = (pet: { client: string; pet: string }, day: string, hour = 9) =>
  ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(owner))
    .send({
      clientId: pet.client,
      petId: pet.pet,
      serviceId: avulsa.id,
      employeeId: employee,
      startsAt: `${day}T${String(hour).padStart(2, '0')}:00:00-03:00`,
    })
    .then((r) => {
      expect(r.status).toBe(201);
      return r.body as { id: string };
    });

/** Avança o atendimento até concluído. */
const conclude = async (id: string): Promise<void> => {
  for (const status of ['confirmado', 'em_atendimento', 'pronto', 'concluido']) {
    await ctx
      .http()
      .post(`/v1/appointments/${id}/status`)
      .set(...bearer(owner))
      .send({ status })
      .expect(201);
  }
};

const sell = (body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/sales')
    .set(...bearer(owner))
    .send({ clientId: luna.client, employeeId: employee, payment: 'pix', ...body });

const balanceOf = async (petId: string): Promise<Balance> => {
  const res = await ctx
    .http()
    .get(`/v1/packages/pets/${petId}/balance`)
    .set(...bearer(owner))
    .expect(200);
  // Pet sem saldo: a API responde 200 sem corpo (null); o supertest entrega {} nesse caso.
  return (res.text ? res.body : null) as Balance;
};

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  employee = (
    await ctx
      .http()
      .post('/v1/employees')
      .set(...bearer(owner))
      .send({ name: 'Caio', role: 'cuidador' })
      .expect(201)
  ).body.id;
  pacote = await createService({
    name: 'Pacote 10 diárias',
    price: 70000,
    billingType: 'pacote',
    packageDays: 10,
    validityDays: 60,
  });
  mensal = await createService({
    name: 'Mensal 3x',
    price: 90000,
    billingType: 'mensal',
    daysPerWeek: 3,
  });
  avulsa = await createService({ name: 'Diária avulsa', price: 8000, billingType: 'diaria' });
  pacoteSemValidade = await createService({
    name: 'Pacote 5 diárias',
    price: 40000,
    billingType: 'pacote',
    packageDays: 5,
  });
  luna = await createClient('Ana', ['Luna', 'Thor']);
});
afterAll(async () => ctx.app.close());

describe('compra do pacote com vencimento e saldo', () => {
  it('pacote de 10 diárias com validade de 60 dias grava saldo 10 e vencimento 60 dias depois', async () => {
    ctx.clock.set('2026-11-09T15:00:00Z'); // segunda de manhã, em Brasília
    const sale = await sell({ items: [{ productId: pacote.id, qty: 1 }], petId: luna.pet }).expect(
      201,
    );
    expect(sale.body.pet).toEqual({ id: luna.pet, name: 'Luna' });
    expect(sale.body.purchases).toHaveLength(1);
    expect(sale.body.purchases[0]).toMatchObject({ kind: 'pacote', daysBought: 10 });
    expect(sale.body.purchases[0]!.expiresAt).toBe('2027-01-08T15:00:00.000Z');
    // A venda mostra a diária coberta pelo pacote.
    expect(sale.body.items[0]).toMatchObject({ packageDays: 10 });

    const saldo = await balanceOf(luna.pet);
    expect(saldo).toMatchObject({ available: 10 });
    expect(saldo!.purchases[0]).toMatchObject({ kind: 'pacote', remaining: 10 });
    // O outro pet do mesmo tutor não usa o saldo da Luna.
    const thor = await ctx.prisma.pet.findFirstOrThrow({
      where: { clientId: luna.client, name: 'Thor' },
    });
    expect(await balanceOf(thor.id)).toBeNull();
  });

  it('recusa venda de pacote sem pet ou com pet de outro tutor, e nada é gravado', async () => {
    const before = await ctx.prisma.packagePurchase.count();
    await sell({ items: [{ productId: pacote.id, qty: 1 }] }).expect(400);
    const other = await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name: 'Bia', pets: [{ name: 'Mel', species: 'cao' }] })
      .expect(201);
    await sell({ items: [{ productId: pacote.id, qty: 1 }], petId: other.body.pets[0].id }).expect(
      400,
    );
    // Com pet de outro tutor a venda falha inteira: sem compra e sem venda.
    expect(await ctx.prisma.packagePurchase.count()).toBe(before);
    const sales = await ctx
      .http()
      .get('/v1/sales')
      .set(...bearer(owner))
      .expect(200);
    expect((sales.body as Page<Sale>).total).toBe(1);
  });

  it('dois atendimentos concluídos baixam 2; faltou ou cancelado mantém o saldo', async () => {
    ctx.clock.set('2026-11-10T12:00:00Z');
    const a = await book(luna, '2026-11-10');
    const b = await book(luna, '2026-11-11');
    const c = await book(luna, '2026-11-12');
    const d = await book(luna, '2026-11-13');
    await conclude(a.id);
    await conclude(b.id);
    expect(await balanceOf(luna.pet)).toMatchObject({ available: 8 });
    // Falta e cancelamento não consomem.
    await ctx
      .http()
      .post(`/v1/appointments/${c.id}/status`)
      .set(...bearer(owner))
      .send({ status: 'faltou' })
      .expect(201);
    await ctx
      .http()
      .post(`/v1/appointments/${d.id}/status`)
      .set(...bearer(owner))
      .send({ status: 'confirmado' })
      .expect(201);
    await ctx
      .http()
      .post(`/v1/appointments/${d.id}/status`)
      .set(...bearer(owner))
      .send({ status: 'cancelado' })
      .expect(201);
    expect(await balanceOf(luna.pet)).toMatchObject({ available: 8 });

    // Cobrar no caixa também conclui: baixa uma, e cobrar de novo não baixa outra vez.
    const e = await book(luna, '2026-11-14', 10);
    const sale = await sell({
      items: [{ productId: avulsa.id, qty: 1 }],
      petId: luna.pet,
      appointmentIds: [e.id],
    }).expect(201);
    expect(sale.body.finished).toEqual([{ appointmentId: e.id, purchaseId: expect.any(String) }]);
    // Concluído de novo não baixa outra diária.
    await ctx
      .http()
      .post(`/v1/appointments/${e.id}/status`)
      .set(...bearer(owner))
      .send({ status: 'pronto' })
      .expect(409);
    expect(await balanceOf(luna.pet)).toMatchObject({ available: 7 });
  });

  it('mensal de 3 dias por semana vence em 30 dias; o 4º dia da semana oferece a diária avulsa', async () => {
    ctx.clock.set('2026-11-16T14:00:00Z'); // segunda, em Brasília
    const pet = await createClient('Carla', ['Nina']);
    const sale = await sell({
      items: [{ productId: mensal.id, qty: 1 }],
      petId: pet.pet,
      clientId: pet.client,
    }).expect(201);
    ctx.clock.set('2026-11-16T15:00:00Z');
    expect(sale.body.purchases[0]).toMatchObject({
      kind: 'mensal',
      daysPerWeek: 3,
      daysBought: null,
    });
    expect(sale.body.purchases[0]!.expiresAt).toBe('2026-12-16T14:00:00.000Z');

    // Segunda a domingo: três dias baixam; o 4º não baixa e oferece a diária avulsa.
    const days: string[] = [];
    for (const day of ['2026-11-16', '2026-11-17', '2026-11-18']) {
      const a = await book(pet, day, 8);
      days.push(a.id);
      await conclude(a.id);
    }
    const fourth = await book(pet, '2026-11-19', 8);
    await conclude(fourth.id);
    // O mensal não tem total: o saldo segue sem limite, mas o limite semanal está atingido.
    // A baixa do 4º dia não aconteceu e a creche fica com a diária avulsa (serviço de cobrança diária).
    const used = await ctx.prisma.packageUsage.count({ where: { appointmentId: { in: days } } });
    expect(used).toBe(3);
    expect(avulsa.billingType).toBe('diaria');
    // Na semana seguinte o limite volta.
    await conclude((await book(pet, '2026-11-23', 8)).id);
    expect(
      await ctx.prisma.packageUsage.count({ where: { purchaseId: sale.body.purchases[0]!.id } }),
    ).toBe(4); // 3 da semana + 1 da seguinte
  });

  it('pacote vencido não baixa saldo; mudar a validade do serviço não muda compras já gravadas', async () => {
    ctx.clock.set('2026-11-20T12:00:00Z');
    const pet = await createClient('Diego', ['Rex']);
    const sale = await sell({
      items: [{ productId: pacoteSemValidade.id, qty: 1 }],
      petId: pet.pet,
      clientId: pet.client,
    }).expect(201);
    const purchaseId = sale.body.purchases[0]!.id;
    expect(sale.body.purchases[0]!.expiresAt).toBeNull();

    // Atualiza a validade do serviço depois da compra: a compra continua sem vencimento.
    await ctx
      .http()
      .patch(`/v1/products/${pacoteSemValidade.id}`)
      .set(...bearer(owner))
      .send({ validityDays: 3650 })
      .expect(200);
    const row = await ctx.prisma.packagePurchase.findUniqueOrThrow({ where: { id: purchaseId } });
    expect(row.expiresAt).toBeNull();

    // Pacote com validade que já venceu: não baixa.
    ctx.clock.set('2026-11-21T12:00:00Z');
    const expired = await createService({
      name: 'Pacote expirado',
      price: 10000,
      billingType: 'pacote',
      packageDays: 1,
      validityDays: 1,
    });
    const other = await createClient('Elisa', ['Zoe']);
    await sell({
      items: [{ productId: expired.id, qty: 1 }],
      petId: other.pet,
      clientId: other.client,
    }).expect(201);
    ctx.clock.set('2026-11-23T12:00:00Z'); // depois de 2 dias de validade
    const a = await book(other, '2026-11-23');
    await conclude(a.id);
    expect(await balanceOf(other.pet)).toBeNull();
    expect(await ctx.prisma.packageUsage.count({ where: { appointmentId: a.id } })).toBe(0);

    // O pacote sem validade continua valendo para sempre.
    ctx.clock.set('2026-12-25T12:00:00Z');
    const b = await book(pet, '2026-12-25');
    await conclude(b.id);
    expect(await balanceOf(pet.pet)).toMatchObject({ available: 4 });
  });

  it('consome primeiro o que vence antes e a soma aparece na tela de clientes', async () => {
    ctx.clock.set('2026-12-01T12:00:00Z');
    const pet = await createClient('Fabio', ['Bia']);
    const short = await createService({
      name: 'Pacote 2 diárias 10 dias',
      price: 12000,
      billingType: 'pacote',
      packageDays: 2,
      validityDays: 10,
    });
    await sell({
      items: [{ productId: pacote.id, qty: 1 }],
      petId: pet.pet,
      clientId: pet.client,
    }).expect(201); // vence 30/01
    await sell({
      items: [{ productId: short.id, qty: 1 }],
      petId: pet.pet,
      clientId: pet.client,
    }).expect(201); // vence 11/12
    const balance = await balanceOf(pet.pet);
    expect(balance!.purchases.map((p) => p.expiresAt)).toEqual([
      '2026-12-11T12:00:00.000Z',
      '2027-01-30T12:00:00.000Z',
    ]);
    const a = await book(pet, '2026-12-01');
    await conclude(a.id);
    const used = await ctx.prisma.packagePurchase.findMany({ where: { petId: pet.pet } });
    expect(used.find((p) => p.daysBought === 2)!.daysUsed).toBe(1);
    expect(used.find((p) => p.daysBought === 10)!.daysUsed).toBe(0);

    const clients = (
      await ctx
        .http()
        .get('/v1/clients')
        .set(...bearer(owner))
        .expect(200)
    ).body as { id: string; name: string; balance: number }[];
    expect(clients.find((c) => c.id === pet.client)!.balance).toBe(11);
    // A soma também aparece na ficha do cliente.
    const detail = await ctx
      .http()
      .get(`/v1/clients/${pet.client}`)
      .set(...bearer(owner))
      .expect(200);
    expect((detail.body as { balance: number }).balance).toBe(11);
    const perPet = await ctx
      .http()
      .get(`/v1/packages/clients/${pet.client}/balance`)
      .set(...bearer(owner))
      .expect(200);
    expect(perPet.body).toEqual({ available: 11, pets: [{ petId: pet.pet, available: 11 }] });
  });

  it('uma segunda loja não vê nem mexe nas compras e saldos da primeira', async () => {
    const other = await signup(ctx);
    const purchases = await ctx.prisma.packagePurchase.findMany({
      where: { shopId: owner.shop.id },
    });
    expect(purchases.length).toBeGreaterThan(0);
    const first = purchases[0]!;

    const http = ctx.http();
    const listed = await http
      .get('/v1/sales')
      .set(...bearer(other))
      .expect(200);
    expect((listed.body as Sale).items).toHaveLength(0);
    const clientBalance = await http
      .get(`/v1/packages/clients/${first.clientId}/balance`)
      .set(...bearer(other))
      .expect(200);
    expect(clientBalance.body).toEqual({ available: 0, pets: [] });
    const petBalance = await http
      .get(`/v1/packages/pets/${first.petId}/balance`)
      .set(...bearer(other))
      .expect(200);
    expect(petBalance.text ? petBalance.body : null).toBeNull();
    expect(await ctx.prisma.packagePurchase.count({ where: { id: first.id } })).toBe(1);

    // E a outra loja não vê os clientes desta.
    const clients = await http
      .get('/v1/clients')
      .set(...bearer(other))
      .expect(200);
    expect((clients.body as { id: string }[]).map((c) => c.id)).not.toContain(first.clientId);
  });
});

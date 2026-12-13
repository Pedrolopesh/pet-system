import type { AuthResponse, InviteLink, Product } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

// PET-3: serviços da creche com forma de cobrança (diária, pacote, mensal, pernoite e transporte).

let ctx: Ctx;
let owner: AuthResponse;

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

const service = (body: Record<string, unknown>) => ({
  category: 'servico',
  cost: 0,
  stock: null,
  ...body,
});

const create = (session: AuthResponse, body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/products')
    .set(...bearer(session))
    .send(body);

const list = async (session: AuthResponse, query = ''): Promise<Product[]> =>
  (
    await ctx
      .http()
      .get(`/v1/products${query}`)
      .set(...bearer(session))
      .expect(200)
  ).body;

const countInDb = () => ctx.prisma.product.count({ where: { shopId: owner.shop.id } });

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
});
afterAll(async () => ctx.app.close());

describe('cadastro dos serviços da creche', () => {
  it('o dono cadastra os 5 serviços e eles voltam na listagem com os campos certos', async () => {
    const bodies = [
      service({ name: 'Diária', price: 8000, billingType: 'diaria', serviceLine: 'creche' }),
      service({
        name: 'Pacote 10 diárias',
        price: 70000,
        billingType: 'pacote',
        packageDays: 10,
        validityDays: 60,
      }),
      service({ name: 'Mensal 3x', price: 90000, billingType: 'mensal', daysPerWeek: 3 }),
      service({ name: 'Pernoite', price: 12000, billingType: 'pernoite', serviceLine: 'hospedagem' }),
      service({
        name: 'Transporte',
        price: 2500,
        billingType: 'transporte',
        serviceLine: 'transporte',
      }),
    ];
    for (const body of bodies) await create(owner, body).expect(201);

    const byName = new Map(
      (await list(owner, '?category=servico')).map((p) => [p.name, p] as const),
    );
    expect(byName.get('Diária')).toMatchObject({
      price: 8000,
      billingType: 'diaria',
      serviceLine: 'creche',
      packageDays: null,
      validityDays: null,
      daysPerWeek: null,
    });
    expect(byName.get('Pacote 10 diárias')).toMatchObject({
      price: 70000,
      billingType: 'pacote',
      serviceLine: 'creche',
      packageDays: 10,
      validityDays: 60,
      daysPerWeek: null,
    });
    expect(byName.get('Mensal 3x')).toMatchObject({
      price: 90000,
      billingType: 'mensal',
      serviceLine: 'creche',
      packageDays: null,
      validityDays: null,
      daysPerWeek: 3,
    });
    expect(byName.get('Pernoite')).toMatchObject({
      price: 12000,
      billingType: 'pernoite',
      serviceLine: 'hospedagem',
    });
    expect(byName.get('Transporte')).toMatchObject({
      price: 2500,
      billingType: 'transporte',
      serviceLine: 'transporte',
    });
    // Transporte cobrado por dia de uso: 3 dias × R$ 25 = R$ 75.
    expect(3 * byName.get('Transporte')!.price).toBe(7500);
  });

  it('o pacote aceita validade vazia (sem prazo) e o mensal aceita uso livre', async () => {
    const pacote = await create(
      owner,
      service({ name: 'Pacote sem prazo', price: 40000, billingType: 'pacote', packageDays: 5 }),
    ).expect(201);
    expect(pacote.body).toMatchObject({ packageDays: 5, validityDays: null });
    const mensal = await create(
      owner,
      service({ name: 'Mensal livre', price: 150000, billingType: 'mensal' }),
    ).expect(201);
    expect(mensal.body).toMatchObject({ billingType: 'mensal', daysPerWeek: null });
  });

  it('serviço sem forma de cobrança fica diária na linha creche', async () => {
    const res = await create(owner, service({ name: 'Meia diária', price: 4500 })).expect(201);
    expect(res.body).toMatchObject({ billingType: 'diaria', serviceLine: 'creche' });
  });

  it('a lista filtra pela linha', async () => {
    expect((await list(owner, '?serviceLine=hospedagem')).map((p) => p.name)).toEqual([
      'Pernoite',
    ]);
    expect((await list(owner, '?serviceLine=transporte')).map((p) => p.name)).toEqual([
      'Transporte',
    ]);
    // Ração guarda o padrão do banco, mas não entra na linha creche.
    await create(owner, {
      name: 'Ração 1 kg',
      category: 'racao',
      price: 3000,
      cost: 1800,
      stock: 1,
    }).expect(201);
    const creche = await list(owner, '?serviceLine=creche');
    expect(creche.every((p) => p.category === 'servico' && p.serviceLine === 'creche')).toBe(true);
    expect(creche.map((p) => p.name)).not.toContain('Ração 1 kg');
    expect(await list(owner, '?serviceLine=creche&category=racao')).toEqual([]);
  });

  it('produto de prateleira não tem forma de cobrança', async () => {
    const racao = (await list(owner, '?category=racao'))[0]!;
    expect(racao).toMatchObject({
      billingType: null,
      serviceLine: null,
      packageDays: null,
      validityDays: null,
      daysPerWeek: null,
    });
    const before = await countInDb();
    await create(owner, {
      name: 'Ração errada',
      category: 'racao',
      price: 100,
      cost: 50,
      stock: 1,
      billingType: 'pacote',
      packageDays: 3,
    }).expect(400);
    expect(await countInDb()).toBe(before);
  });
});

describe('regras recusadas com 400, sem gravar nada', () => {
  it.each([
    ['pacote sem diárias', { billingType: 'pacote' }],
    ['pacote com zero diárias', { billingType: 'pacote', packageDays: 0 }],
    ['mensal com 8 dias por semana', { billingType: 'mensal', daysPerWeek: 8 }],
    ['validade num serviço diária', { billingType: 'diaria', validityDays: 30 }],
    ['dias por semana num pacote', { billingType: 'pacote', packageDays: 10, daysPerWeek: 3 }],
    ['diárias no pacote num mensal', { billingType: 'mensal', packageDays: 10 }],
    ['forma de cobrança desconhecida', { billingType: 'semanal' }],
    ['linha desconhecida', { serviceLine: 'banho' }],
  ])('%s', async (_, extra) => {
    const before = await countInDb();
    const res = await create(owner, service({ name: 'Inválido', price: 1000, ...extra })).expect(
      400,
    );
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(await countInDb()).toBe(before);
    const names = (await list(owner, '?includeInactive=true')).map((p) => p.name);
    expect(names).not.toContain('Inválido');
  });

  it('na edição, a regra vale para o serviço como fica depois da mudança', async () => {
    const pacote: Product = (
      await create(
        owner,
        service({
          name: 'Pacote 20',
          price: 130000,
          billingType: 'pacote',
          packageDays: 20,
          validityDays: 90,
        }),
      ).expect(201)
    ).body;
    const patch = (body: Record<string, unknown>) =>
      ctx
        .http()
        .patch(`/v1/products/${pacote.id}`)
        .set(...bearer(owner))
        .send(body);

    await patch({ packageDays: null }).expect(400);
    await patch({ daysPerWeek: 8 }).expect(400);
    await patch({ daysPerWeek: 3 }).expect(400);
    // Vira diária, mas a validade e as diárias do pacote continuam: recusa.
    await patch({ billingType: 'diaria' }).expect(400);
    await patch({ billingType: 'diaria', packageDays: null }).expect(400);
    // Nada mudou no banco.
    expect(
      await ctx.prisma.product.findUniqueOrThrow({
        where: { id: pacote.id },
        select: { billingType: true, packageDays: true, validityDays: true, daysPerWeek: true },
      }),
    ).toEqual({ billingType: 'pacote', packageDays: 20, validityDays: 90, daysPerWeek: null });

    // Limpando os campos do pacote, vira mensal 5x.
    const ok = await patch({
      billingType: 'mensal',
      packageDays: null,
      validityDays: null,
      daysPerWeek: 5,
    }).expect(200);
    expect(ok.body).toMatchObject({
      billingType: 'mensal',
      packageDays: null,
      validityDays: null,
      daysPerWeek: 5,
    });
    // Troca de linha sozinha passa.
    const line = await patch({ serviceLine: 'hospedagem' }).expect(200);
    expect(line.body.serviceLine).toBe('hospedagem');
  });

  it('serviço que vira produto volta ao padrão e não aceita forma de cobrança', async () => {
    const mensal: Product = (
      await create(
        owner,
        service({ name: 'Mensal 2x', price: 70000, billingType: 'mensal', daysPerWeek: 2 }),
      ).expect(201)
    ).body;
    const patch = (body: Record<string, unknown>) =>
      ctx
        .http()
        .patch(`/v1/products/${mensal.id}`)
        .set(...bearer(owner))
        .send(body);
    await patch({ category: 'acessorio', billingType: 'mensal' }).expect(400);
    const res = await patch({ category: 'acessorio' }).expect(200);
    expect(res.body).toMatchObject({
      category: 'acessorio',
      stock: 0,
      billingType: null,
      serviceLine: null,
      daysPerWeek: null,
    });
    expect(
      await ctx.prisma.product.findUniqueOrThrow({
        where: { id: mensal.id },
        select: { billingType: true, serviceLine: true, daysPerWeek: true },
      }),
    ).toEqual({ billingType: 'diaria', serviceLine: 'creche', daysPerWeek: null });
    // De volta a serviço, começa como diária na linha creche.
    const back = await patch({ category: 'servico' }).expect(200);
    expect(back.body).toMatchObject({ billingType: 'diaria', serviceLine: 'creche' });
  });
});

describe('permissões', () => {
  it('o atendente recebe 403 ao criar ou editar; o gerente consegue', async () => {
    const staff = await member('atendente');
    const manager = await member('gerente');
    const body = service({ name: 'Pernoite VIP', price: 18000, billingType: 'pernoite' });

    const before = await countInDb();
    await create(staff, body).expect(403);
    expect(await countInDb()).toBe(before);

    const created: Product = (await create(manager, body).expect(201)).body;
    expect(created).toMatchObject({ billingType: 'pernoite', serviceLine: 'creche' });

    await ctx
      .http()
      .patch(`/v1/products/${created.id}`)
      .set(...bearer(staff))
      .send({ serviceLine: 'hospedagem', price: 1 })
      .expect(403);
    const edited = await ctx
      .http()
      .patch(`/v1/products/${created.id}`)
      .set(...bearer(manager))
      .send({ serviceLine: 'hospedagem', price: 19000 })
      .expect(200);
    expect(edited.body).toMatchObject({ serviceLine: 'hospedagem', price: 19000 });

    // O atendente continua lendo os serviços (caixa e agenda).
    expect((await list(staff, '?category=servico')).length).toBeGreaterThan(0);
  });
});

describe('serviços que já existiam e isolamento', () => {
  it('serviço gravado sem os campos novos fica diária na linha creche (padrão da migration)', async () => {
    // Simula um serviço anterior à migration: o insert não informa as colunas novas.
    const old = await ctx.prisma.product.create({
      data: {
        shopId: owner.shop.id,
        name: 'Diária antiga',
        category: 'servico',
        price: 7500,
        cost: 2500,
        stock: null,
        durationMinutes: 540,
      },
    });
    expect(old).toMatchObject({
      billingType: 'diaria',
      serviceLine: 'creche',
      packageDays: null,
      validityDays: null,
      daysPerWeek: null,
    });
    const listed = (await list(owner)).find((p) => p.id === old.id);
    expect(listed).toMatchObject({ billingType: 'diaria', serviceLine: 'creche' });
  });

  it('a diária antiga continua na agenda e no caixa', async () => {
    const old = (await list(owner)).find((p) => p.name === 'Diária antiga')!;
    const emp = await ctx
      .http()
      .post('/v1/employees')
      .set(...bearer(owner))
      .send({ name: 'Bia', role: 'cuidador' })
      .expect(201);
    const client = await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name: 'Tutor', pets: [{ name: 'Thor', species: 'cao' }] })
      .expect(201);
    const appt = await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({
        clientId: client.body.id,
        petId: client.body.pets[0].id,
        serviceId: old.id,
        startsAt: '2026-11-11T11:00:00Z',
      })
      .expect(201);
    expect(appt.body.price).toBe(7500);
    const sale = await ctx
      .http()
      .post('/v1/sales')
      .set(...bearer(owner))
      .send({
        items: [{ productId: old.id, qty: 1 }],
        employeeId: emp.body.id,
        payment: 'pix',
      })
      .expect(201);
    expect(sale.body.total).toBe(7500);
  });

  it('uma segunda loja não vê nem edita os serviços da primeira', async () => {
    const other = await signup(ctx);
    const theirs = await list(other, '?includeInactive=true');
    const mine = new Set((await list(owner, '?includeInactive=true')).map((p) => p.id));
    expect(mine.size).toBeGreaterThan(0);
    expect(theirs.filter((p) => mine.has(p.id))).toHaveLength(0);
    expect(theirs).toHaveLength(0);
    expect(await list(other, '?serviceLine=hospedagem')).toHaveLength(0);
    const target = [...mine][0]!;
    await ctx
      .http()
      .patch(`/v1/products/${target}`)
      .set(...bearer(other))
      .send({ billingType: 'pernoite' })
      .expect(404);
  });
});

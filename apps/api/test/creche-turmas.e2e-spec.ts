import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AuthResponse, Hoje, TurmasDay } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let diaria: string;

// O relógio de teste está em 10/11/2026 às 12h de Brasília (hoje = 2026-11-10). Cada cenário usa o
// seu dia fixo, para um não depender da ocupação do outro.
const TODAY = '2026-11-10';
const FULL_DAY = '2026-12-14';
const FREE_DAY = '2026-12-15';
const RACE_DAY = '2026-12-16';
const MOVE_DAY = '2026-12-17';
const at = (day: string, hhmm = '09:00') => `${day}T${hhmm}:00-03:00`;

const signupCreche = async (): Promise<AuthResponse> =>
  (
    await ctx
      .http()
      .post('/v1/auth/signup')
      .send({
        shopName: 'Creche Teste',
        name: 'Dona',
        email: uniqueEmail(),
        password: PASSWORD, // scan-allow: fake
        businessTypes: ['creche'],
        withSampleData: false,
      })
      .expect(201)
  ).body;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signupCreche();
  diaria = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        name: 'Diária',
        category: 'servico',
        price: 9500,
        cost: 0,
        stock: null,
        durationMinutes: 540,
        billingType: 'diaria',
        serviceLine: 'creche',
        occupiesSlot: true,
      })
      .expect(201)
  ).body.id;
  // Lotação por turma: Grandes 2, Médios 1; Pequenos e Filhotes sem número (não bloqueiam).
  await ctx
    .http()
    .patch('/v1/account/rules')
    .set(...bearer(owner))
    .send({ turmaSlotsGrandes: 2, turmaSlotsMedios: 1 })
    .expect(200);
});
afterAll(async () => ctx.app.close());

type Tutor = { client: string; pet: string };

const tutor = async (session: AuthResponse, pet: string): Promise<Tutor> => {
  const c = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(session))
    .send({ name: `Tutor de ${pet}`, pets: [{ name: pet, species: 'cao' }] })
    .expect(201);
  return { client: c.body.id as string, pet: c.body.pets[0].id as string };
};

const porte = (session: AuthResponse, petId: string, body: Record<string, unknown>) =>
  ctx
    .http()
    .patch(`/v1/creche/pets/${petId}/porte`)
    .set(...bearer(session))
    .send(body);

/** Cria o pet já com turma: o porte vai pela mesma rota que a tela usa. */
const petOf = async (name: string, size: string | null): Promise<Tutor> => {
  const t = await tutor(owner, name);
  if (size) await porte(owner, t.pet, { size }).expect(200);
  return t;
};

const book = (t: Tutor, day: string, hhmm = '09:00', session: AuthResponse = owner) =>
  ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(session))
    .send({ clientId: t.client, petId: t.pet, serviceId: diaria, employeeId: null, startsAt: at(day, hhmm) });

const turmasOf = async (day: string, session: AuthResponse = owner): Promise<TurmasDay> =>
  (
    await ctx
      .http()
      .get(`/v1/creche/turmas?day=${day}`)
      .set(...bearer(session))
      .expect(200)
  ).body;

const hoje = async (): Promise<Hoje> =>
  (
    await ctx
      .http()
      .get('/v1/creche/hoje')
      .set(...bearer(owner))
      .expect(200)
  ).body;

describe('Creche nova nasce com 25 lugares (PET-120)', () => {
  it('cadastro com creche grava o limite de partida 25; loja sem creche segue sem limite', async () => {
    const settings = await ctx
      .http()
      .get('/v1/capacity/settings')
      .set(...bearer(owner))
      .expect(200);
    expect(settings.body.daycareCapacity).toBe(25);
    const petshop = await signup(ctx);
    const other = await ctx
      .http()
      .get('/v1/capacity/settings')
      .set(...bearer(petshop))
      .expect(200);
    expect(other.body.daycareCapacity).toBeNull();
  });
});

describe('Migration das turmas: valor de partida das creches que já existem', () => {
  it('usa as vagas salvas em Regras da creche e cai em 25 só quando não há regra', async () => {
    const sql = readFileSync(
      join(process.cwd(), 'prisma/migrations/20261225140000_turmas_pelo_porte/migration.sql'),
      'utf8',
    );
    const update = sql.slice(sql.indexOf('UPDATE "shops"'));
    const comRegra = await signupCreche();
    const semRegra = await signupCreche();
    await ctx
      .http()
      .patch('/v1/account/rules')
      .set(...bearer(comRegra))
      .send({ daycareSlots: 40 })
      .expect(200);
    await ctx.prisma.shop.updateMany({
      where: { id: { in: [comRegra.shop.id, semRegra.shop.id] } },
      data: { daycareCapacity: null },
    });
    // Só as duas lojas deste teste (o banco é compartilhado com os outros arquivos).
    await ctx.prisma.$executeRawUnsafe(
      update.replace('WHERE ', `WHERE "shops"."id" IN ('${comRegra.shop.id}', '${semRegra.shop.id}') AND `),
    );
    const cap = async (s: AuthResponse) =>
      (await ctx.prisma.shop.findUniqueOrThrow({ where: { id: s.shop.id } })).daycareCapacity;
    expect(await cap(comRegra)).toBe(40);
    expect(await cap(semRegra)).toBe(25);
  });
});

describe('Lotação da turma limita a reserva (PET-120)', () => {
  it('turma cheia barra o próximo do mesmo porte; outro porte e pet sem turma passam', async () => {
    await book(await petOf('Rex', 'grande'), FULL_DAY).expect(201);
    await book(await petOf('Thor', 'grande'), FULL_DAY, '10:00').expect(201);

    const barrado = await book(await petOf('Bento', 'grande'), FULL_DAY, '11:00').expect(409);
    expect(barrado.body.code).toBe('CAPACITY_FULL');
    expect(barrado.body.message).toContain('Grandes');
    expect(barrado.body.details.conflicts[0]).toMatchObject({ kind: 'creche', turma: 'grandes', used: 3, limit: 2 });

    // Outro porte (Pequenos, sem número) e pet sem turma não esbarram na lotação de Grandes.
    await book(await petOf('Nina', 'pequeno'), FULL_DAY, '11:00').expect(201);
    await book(await petOf('Sem', null), FULL_DAY, '12:00').expect(201);

    const day = await turmasOf(FULL_DAY);
    expect(day.turmas.find((t) => t.turma === 'grandes')).toMatchObject({ used: 2, limit: 2 });
    expect(day.semTurma).toHaveLength(1);
    // Um dia sem reservas continua livre para Grandes.
    await book(await petOf('Max', 'grande'), FREE_DAY).expect(201);
  });

  it('turma sem número definido não bloqueia, mesmo com muitos pets', async () => {
    for (const nome of ['P1', 'P2', 'P3', 'P4']) await book(await petOf(nome, 'pequeno'), FREE_DAY).expect(201);
    const day = await turmasOf(FREE_DAY);
    expect(day.turmas.find((t) => t.turma === 'pequenos')).toMatchObject({ used: 4, limit: null });
  });

  it('dois pedidos ao mesmo tempo para a última vaga da turma: um passa e o outro é barrado', async () => {
    const [a, b] = await Promise.all([petOf('Duda', 'medio'), petOf('Teca', 'medio')]);
    const results = await Promise.all([book(a, RACE_DAY), book(b, RACE_DAY, '09:30')]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const day = await turmasOf(RACE_DAY);
    expect(day.turmas.find((t) => t.turma === 'medios')).toMatchObject({ used: 1, limit: 1 });
  });

  it('remarcar para um dia com a turma cheia é barrado; remarcar dentro do mesmo dia não conta duas vezes', async () => {
    const a = await petOf('Lua', 'medio');
    const id = (await book(a, MOVE_DAY).expect(201)).body.id as string;
    // Mesmo dia, outro horário: o próprio atendimento não conta contra si.
    await ctx
      .http()
      .patch(`/v1/appointments/${id}`)
      .set(...bearer(owner))
      .send({ startsAt: at(MOVE_DAY, '10:00') })
      .expect(200);
    // RACE_DAY já tem um Médio e o limite é 1.
    const moved = await ctx
      .http()
      .patch(`/v1/appointments/${id}`)
      .set(...bearer(owner))
      .send({ startsAt: at(RACE_DAY, '14:00') })
      .expect(409);
    expect(moved.body.code).toBe('CAPACITY_FULL');
  });
});

describe('GET /creche/turmas e PATCH /creche/pets/:id/porte (PET-120)', () => {
  it('sem login: 401 nas duas rotas', async () => {
    await ctx.http().get(`/v1/creche/turmas?day=${TODAY}`).expect(401);
    await ctx.http().patch('/v1/creche/pets/qualquer/porte').send({ size: 'medio' }).expect(401);
  });

  it('pet de outra loja: 404 e o porte dele não muda', async () => {
    const other = await signupCreche();
    const alheio = await tutor(other, 'Alheio');
    await porte(owner, alheio.pet, { size: 'grande' }).expect(404);
    const mine = await porte(other, alheio.pet, { weightKg: 4 }).expect(200);
    expect(mine.body).toMatchObject({ petId: alheio.pet, turma: 'pequenos' });
  });

  it('pet sem turma é corrigido pelo porte; "pelo peso" (size null) volta a seguir o peso', async () => {
    const t = await tutor(owner, 'Pipoca');
    expect((await porte(owner, t.pet, { weightKg: null }).expect(200)).body.turma).toBeNull();
    expect((await porte(owner, t.pet, { size: 'filhote' }).expect(200)).body.turma).toBe('filhotes');
    // O porte à mão manda sobre o peso...
    expect((await porte(owner, t.pet, { weightKg: 25 }).expect(200)).body.turma).toBe('filhotes');
    // ...até a equipe escolher "pelo peso e idade".
    expect((await porte(owner, t.pet, { size: null }).expect(200)).body.turma).toBe('grandes');
    await porte(owner, t.pet, {}).expect(400);
  });

  it('a soma das turmas mais os sem turma bate com os lugares do Hoje e da creche', async () => {
    const pets = [
      await petOf('H1', 'grande'),
      await petOf('H2', 'pequeno'),
      await petOf('H3', 'filhote'),
      await petOf('H4', null),
    ];
    for (const p of pets) await book(p, TODAY).expect(201);
    const h = await hoje();
    const day = await turmasOf(h.today);
    const soma = day.turmas.reduce((n, t) => n + t.used, 0) + day.semTurma.length;
    expect(day.day).toBe(TODAY);
    expect(soma).toBe(4);
    expect(day.daycare.used).toBe(soma);
    expect(h.slots.used).toBe(soma);
    expect(h.turmas.daycare.used).toBe(soma);
    expect(day.semTurma.map((p) => p.petName)).toEqual(['H4']);
  });

  it('pet pago no caixa e ainda na casa segue contado, igual no Hoje e na Agenda', async () => {
    const t = await petOf('Pago', 'medio');
    const id = (await book(t, TODAY, '08:00').expect(201)).body.id as string;
    const antes = (await turmasOf(TODAY)).daycare.used;
    await ctx
      .http()
      .post('/v1/creche/entrada')
      .set(...bearer(owner))
      .send({ petId: t.pet, appointmentId: id, bringer: { kind: 'tutor', name: 'Tutor de Pago' }, billing: 'avulsa' })
      .expect(201);
    // Pagar no caixa conclui o atendimento sem registrar a saída: o pet segue na casa.
    const employee = (
      await ctx
        .http()
        .post('/v1/employees')
        .set(...bearer(owner))
        .send({ name: 'Caio', role: 'cuidador' })
        .expect(201)
    ).body.id as string;
    await ctx
      .http()
      .post('/v1/sales')
      .set(...bearer(owner))
      .send({ items: [{ productId: diaria, qty: 1 }], employeeId: employee, payment: 'pix', appointmentIds: [id] })
      .expect(201);
    const h = await hoje();
    expect(h.present.map((p) => p.petName)).toContain('Pago');
    const day = await turmasOf(TODAY);
    expect(day.daycare.used).toBe(antes);
    expect(h.slots.used).toBe(day.daycare.used);
    const soma = day.turmas.reduce((n, x) => n + x.used, 0) + day.semTurma.length;
    expect(soma).toBe(day.daycare.used);
    expect(day.turmas.find((x) => x.turma === 'medios')!.pets.map((p) => p.petName)).toContain('Pago');
  });
});

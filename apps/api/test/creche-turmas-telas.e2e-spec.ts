import type {
  AuthResponse,
  Queue,
  RequestView,
  ReservePet,
  ReserveResult,
  TurmasDay,
  TutorMe,
  TutorSession,
} from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, PASSWORD, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;
let diaria: string;

// O relógio de teste está em 10/11/2026 às 12h de Brasília. Cada cenário usa o seu dia.
const D = (n: number) => new Date(Date.UTC(2026, 10, 10 + n, 12)).toISOString().slice(0, 10);
const at = (day: string, hhmm = '09:00') => `${day}T${hhmm}:00-03:00`;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = (
    await ctx
      .http()
      .post('/v1/auth/signup')
      .send({
        shopName: 'Creche Telas',
        name: 'Dona',
        email: uniqueEmail(),
        password: PASSWORD, // scan-allow: fake
        businessTypes: ['creche'],
        withSampleData: false,
      })
      .expect(201)
  ).body;
  slug = `ctt-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  diaria = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        name: 'Creche, diária avulsa',
        category: 'servico',
        price: 8000,
        cost: 0,
        stock: null,
        durationMinutes: 540,
        billingType: 'diaria',
        serviceLine: 'creche',
        occupiesSlot: true,
        onlineBooking: true,
      })
      .expect(201)
  ).body.id;
  await ctx
    .http()
    .post('/v1/employees')
    .set(...bearer(owner))
    .send({ name: 'Carla', role: 'atendente' })
    .expect(201);
  // Creche com 25 lugares (valor de partida) e Grandes com 1 lugar.
  await rules({ turmaSlotsGrandes: 1 }).expect(200);
});
beforeEach(() => ctx.clock.set(NOW));
afterAll(async () => ctx.app.close());

const rules = (body: Record<string, unknown>) =>
  ctx
    .http()
    .patch('/v1/account/rules')
    .set(...bearer(owner))
    .send(body);

/** Tutor do portal com um pet já com porte definido pela creche. */
async function tutor(name: string, pet: string, size: string | null = 'grande') {
  const email = uniqueEmail('tutor');
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  let s = (
    await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  s = (
    await ctx
      .http()
      .post('/v1/tutor/profile')
      .set('Authorization', `Bearer ${s.token}`)
      .send({ name, phone: '(48) 99999-1111', pet: { name: pet, species: 'cao' } }) // scan-allow: telefone falso de teste
      .expect(200)
  ).body;
  const me = (
    await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${s.token}`).expect(200)
  ).body as TutorMe;
  const petId = me.pets[0]!.id;
  if (size)
    await ctx
      .http()
      .patch(`/v1/creche/pets/${petId}/porte`)
      .set(...bearer(owner))
      .send({ size })
      .expect(200);
  return { token: s.token, petId, clientId: me.client.id };
}

const book = (t: { petId: string; clientId: string }, day: string) =>
  ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(owner))
    .send({ clientId: t.clientId, petId: t.petId, serviceId: diaria, employeeId: null, startsAt: at(day) });

const queue = async () =>
  (
    await ctx
      .http()
      .get('/v1/creche/pedidos')
      .set(...bearer(owner))
      .expect(200)
  ).body as Queue;

describe('Pedidos: turma cheia com a creche com vaga (PET-120)', () => {
  it('a fila mostra a turma, não diz que cabe, e o dono encaixa', async () => {
    const day = D(4);
    const a = await tutor('Ana Souza', 'Rex');
    const b = await tutor('Carlos Lima', 'Bob');
    await book(a, day).expect(201);
    const sent = (
      await ctx
        .http()
        .post('/v1/tutor/reservas/pedidos')
        .set('Authorization', `Bearer ${b.token}`)
        .send({ petId: b.petId, kind: 'creche', startDay: day, days: [day], extras: [] })
        .expect(201)
    ).body as RequestView;

    const item = (await queue()).pending.find((x) => x.id === sent.id)!;
    // A creche tem vaga (1 de 25), mas Grandes tem 1 de 1.
    expect(item.checks.map((c) => c.text)).toContain('Grandes: 1 de 1 ocupadas');
    expect(item.checks.find((c) => c.text.startsWith('Grandes'))!.tone).toBe('danger');
    expect(item).toMatchObject({ fits: false, canOverbook: true });

    await ctx
      .http()
      .post(`/v1/creche/pedidos/${sent.id}/confirmar`)
      .set(...bearer(owner))
      .send({})
      .expect(409);
    const done = (
      await ctx
        .http()
        .post(`/v1/creche/pedidos/${sent.id}/confirmar`)
        .set(...bearer(owner))
        .send({ overbook: true })
        .expect(201)
    ).body as RequestView;
    expect(done).toMatchObject({ status: 'confirmada', overCapacity: true });
  });

  it('pet de outra turma no mesmo dia segue cabendo', async () => {
    // D(5) é domingo: fechado por padrão (PET-241); usa a segunda seguinte.
    const day = D(6);
    const a = await tutor('Ana Souza', 'Rex2');
    const m = await tutor('Rita Dias', 'Mel', 'medio');
    await book(a, day).expect(201);
    const sent = (
      await ctx
        .http()
        .post('/v1/tutor/reservas/pedidos')
        .set('Authorization', `Bearer ${m.token}`)
        .send({ petId: m.petId, kind: 'creche', startDay: day, days: [day], extras: [] })
        .expect(201)
    ).body as RequestView;
    const item = (await queue()).pending.find((x) => x.id === sent.id)!;
    expect(item.fits).toBe(true);
    expect(item.checks.some((c) => c.text.startsWith('Médios'))).toBe(false);
  });
});

describe('Agenda de vagas: turma cheia com o dia aberto (PET-120)', () => {
  const reserve = (body: Record<string, unknown>) =>
    ctx
      .http()
      .post('/v1/creche/vagas/reservar')
      .set(...bearer(owner))
      .send({ repeat: 'dia', time: '08:00', waitlist: false, ...body });

  it('a gaveta sabe da turma cheia; a reserva diz qual turma e o encaixe e a espera funcionam', async () => {
    const day = D(7);
    const a = await tutor('Ana Souza', 'Rex3');
    const b = await tutor('Carlos Lima', 'Bob3');
    await book(a, day).expect(201);

    const info = (
      await ctx
        .http()
        .get(`/v1/creche/vagas/pet/${b.petId}?day=${day}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as ReservePet;
    expect(info.turmaFull).toEqual({ turma: 'grandes', used: 1, limit: 1, canOverbook: true });
    // Dia sem a turma cheia: nada a avisar.
    const livre = (
      await ctx
        .http()
        .get(`/v1/creche/vagas/pet/${b.petId}?day=${D(8)}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as ReservePet;
    expect(livre.turmaFull).toBeNull();

    const barrado = await reserve({ petId: b.petId, day }).expect(409);
    expect(barrado.body.message).toContain('turma Grandes');
    expect(barrado.body.message).not.toContain('O dia está lotado');

    const encaixe = (await reserve({ petId: b.petId, day, confirmOverCapacity: true }).expect(201))
      .body as ReserveResult;
    expect(encaixe.reserved).toHaveLength(1);

    // Espera: um terceiro pet grande entra na lista do dia.
    const c = await tutor('Rita Dias', 'Mel3');
    const espera = (await reserve({ petId: c.petId, day, waitlist: true }).expect(201))
      .body as ReserveResult;
    expect(espera.waitlisted).toBe(true);
  });
});

describe('Um número só para as vagas da creche (PET-120)', () => {
  it('Regras da creche e a Agenda andam juntas, nos dois sentidos', async () => {
    const limit = async () =>
      (
        await ctx
          .http()
          .get('/v1/capacity/settings')
          .set(...bearer(owner))
          .expect(200)
      ).body.daycareCapacity as number | null;
    const day = async () =>
      (
        await ctx
          .http()
          .get(`/v1/creche/turmas?day=${D(9)}`)
          .set(...bearer(owner))
          .expect(200)
      ).body as TurmasDay;
    const shown = async () =>
      (
        await ctx
          .http()
          .get('/v1/account/rules')
          .set(...bearer(owner))
          .expect(200)
      ).body.daycareSlots as number;

    expect(await limit()).toBe(25);
    expect(await shown()).toBe(25);

    // Regras da creche -> Agenda
    await rules({ daycareSlots: 40 }).expect(200);
    expect(await limit()).toBe(40);
    expect((await day()).daycare.limit).toBe(40);
    expect(await shown()).toBe(40);

    // Vagas por dia (Agenda) -> Regras da creche
    await ctx
      .http()
      .patch('/v1/capacity/settings')
      .set(...bearer(owner))
      .send({ daycareCapacity: 30 })
      .expect(200);
    expect(await shown()).toBe(30);
    expect((await day()).daycare.limit).toBe(30);
  });
});

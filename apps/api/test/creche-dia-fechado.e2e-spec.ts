import type { AuthResponse, CloseDayResult, VagasDayDetail, VagasWeek } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  bearer,
  createTestApp,
  type Ctx,
  PASSWORD,
  signup,
  uniqueEmail,
} from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let today: string;

const addDays = (day: string, n: number): string =>
  new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const as = (s: AuthResponse) => ({
  get: (path: string) =>
    ctx
      .http()
      .get(`/v1${path}`)
      .set(...bearer(s)),
  post: (path: string, body: Record<string, unknown> = {}) =>
    ctx
      .http()
      .post(`/v1${path}`)
      .set(...bearer(s))
      .send(body),
  patch: (path: string, body: Record<string, unknown>) =>
    ctx
      .http()
      .patch(`/v1${path}`)
      .set(...bearer(s))
      .send(body),
});

const tutorPet = async (
  tutor: string,
  pet: string,
  extra: Record<string, unknown> = {},
): Promise<string> =>
  (await as(owner).post('/clients', { name: tutor, ...extra, pets: [{ name: pet, species: 'cao' }] }).expect(201))
    .body.pets[0].id;
const detail = async (day: string): Promise<VagasDayDetail> =>
  (await as(owner).get(`/creche/vagas/dia/${day}`).expect(200)).body;
const week = async (from: string): Promise<VagasWeek> =>
  (await as(owner).get(`/creche/vagas?from=${from}`).expect(200)).body;

/** Reserva 4 pets no dia: dois com e-mail e dois sem (um com telefone). */
async function fourReservations(day: string): Promise<void> {
  const pets = [
    await tutorPet('Ana Lima', 'Luna', { email: 'ana@exemplo.com' }),
    await tutorPet('Bia Souza', 'Fred', { email: 'bia@exemplo.com' }),
    await tutorPet('Caio Reis', 'Thor', { phone: '48999990000' }),
    await tutorPet('Dani Melo', 'Mel'),
  ];
  for (const petId of pets) await as(owner).post('/creche/vagas/reservar', { petId, day }).expect(201);
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  await as(owner)
    .post('/products', {
      category: 'servico',
      name: 'Diária',
      price: 9500,
      cost: 0,
      stock: null,
      durationMinutes: 540,
      billingType: 'diaria',
      serviceLine: 'creche',
      occupiesSlot: true,
    })
    .expect(201);
  await as(owner).patch('/capacity/settings', { daycareCapacity: 6 }).expect(200);
  today = (await week(addDays('2026-11-10', 0))).today;
  const link = (await as(owner).post('/account/invites', { role: 'atendente' }).expect(201)).body;
  attendant = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: link.token, name: 'Carla', email: uniqueEmail('atendente'), password: PASSWORD })
      .expect(201)
  ).body;
});
afterAll(async () => ctx.app.close());

describe('Fechar e reabrir o dia (PET-245)', () => {
  it('com reservas, pede a escolha; Avisar mantém as 4 reservas e manda e-mail automático', async () => {
    const day = addDays(today, 2);
    await fourReservations(day);
    const ask = await as(owner).post('/creche/vagas/dia/fechar', { day }).expect(409);
    expect(ask.body.details ?? ask.body.error?.details).toMatchObject({ reservations: 4 });

    const sentBefore = ctx.mailer.sent.length;
    const r = (await as(owner).post('/creche/vagas/dia/fechar', { day, action: 'avisar' }).expect(201))
      .body as CloseDayResult;
    expect(r.reservations).toBe(4);
    expect(r.emailed.map((e) => e.petName).sort()).toEqual(['Fred', 'Luna']);
    expect(r.whatsapp.map((w) => w.petName).sort()).toEqual(['Mel', 'Thor']);
    expect(r.whatsapp.find((w) => w.petName === 'Thor')!.link).toMatch(/^https:\/\/wa\.me\/5548999990000\?text=/);
    expect(r.whatsapp.find((w) => w.petName === 'Mel')!.link).toBeNull();
    await new Promise((res) => setTimeout(res, 20));
    expect(ctx.mailer.sent.slice(sentBefore).map((m) => m.to).sort()).toEqual([
      'ana@exemplo.com',
      'bia@exemplo.com',
    ]);
    // O dia fecha só para novas reservas: as 4 continuam.
    expect((await detail(day)).used).toBe(4);
    expect((await week(day)).days[0]!.situation).toBe('fechada');
    const novo = await tutorPet('Eva Dias', 'Bolt');
    await as(owner).post('/creche/vagas/reservar', { petId: novo, day }).expect(400);
  });

  it('Liberar exige confirmação, cancela as 4 reservas e reabrir não traz de volta', async () => {
    const day = addDays(today, 3);
    await fourReservations(day);
    await as(owner).post('/creche/vagas/dia/fechar', { day, action: 'liberar' }).expect(409);
    expect((await detail(day)).used).toBe(4);
    const r = (
      await as(owner).post('/creche/vagas/dia/fechar', { day, action: 'liberar', confirm: true }).expect(201)
    ).body as CloseDayResult;
    expect(r.released).toBe(4);
    expect((await detail(day)).used).toBe(0);

    await as(owner).post(`/creche/vagas/dia/${day}/reabrir`).expect(200);
    const w = (await week(day)).days[0]!;
    expect(w.situation).toBe('aberta');
    expect(w.used).toBe(0);
    expect((await detail(day)).rows).toHaveLength(0);
    await as(owner).post(`/creche/vagas/dia/${day}/reabrir`).expect(409);
  });

  it('dia sem reservas fecha direto; reabrir um dia no meio de uma faixa mantém o resto fechado', async () => {
    const a = addDays(today, 10);
    await as(owner).post('/calendario', { kind: 'sem_creche', startDay: a, endDay: addDays(a, 2) }).expect(201);
    await as(owner).post(`/creche/vagas/dia/${addDays(a, 1)}/reabrir`).expect(200);
    const days = (await week(a)).days;
    expect(days.slice(0, 3).map((d) => d.situation)).toEqual(['fechada', 'aberta', 'fechada']);
    const free = addDays(today, 13);
    const r = (await as(owner).post('/creche/vagas/dia/fechar', { day: free }).expect(201)).body as CloseDayResult;
    expect(r).toMatchObject({ reservations: 0, action: null });
  });

  it('atendente não fecha nem reabre o dia', async () => {
    const day = addDays(today, 14);
    await as(attendant).post('/creche/vagas/dia/fechar', { day }).expect(403);
    await as(attendant).post(`/creche/vagas/dia/${day}/reabrir`).expect(403);
  });
});

describe('Limite abaixo das reservas já feitas (PET-245)', () => {
  it('recusa limite menor e aceita o igual, na loja e na exceção do dia', async () => {
    const day = addDays(today, 5);
    await fourReservations(day);
    const low = await as(owner).patch('/capacity/settings', { daycareCapacity: 3 }).expect(409);
    // A mensagem traz o que foi pedido e quantas reservas ocupam o dia.
    const msg = JSON.stringify(low.body);
    expect(msg).toContain('Você pediu 3 vagas de creche');
    expect(msg).toContain('já há 4 reservas em');
    expect(msg).toContain('Digite 4 ou mais');
    await as(owner).patch('/capacity/settings', { daycareCapacity: 4 }).expect(200);

    await as(owner)
      .post('/capacity/exceptions', { day, daycareCapacity: 3 })
      .expect(409);
    const ok = await as(owner).post('/capacity/exceptions', { day, daycareCapacity: 4 }).expect(201);
    await as(owner).patch(`/capacity/exceptions/${ok.body.id}`, { daycareCapacity: 2 }).expect(409);
    await as(owner).patch(`/capacity/exceptions/${ok.body.id}`, { daycareCapacity: 5 }).expect(200);
  });
});

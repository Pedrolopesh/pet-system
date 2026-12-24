import type { AuthResponse, InviteLink, ReservePet } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

// PET-76: as reservas seguem as regras da creche. O relógio de teste está em 10/11/2026 (terça).

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let mensalId: string;

const post = (s: AuthResponse, path: string, body: Record<string, unknown> = {}) =>
  ctx
    .http()
    .post(`/v1${path}`)
    .set(...bearer(s))
    .send(body);
const patch = (path: string, body: Record<string, unknown>) =>
  ctx
    .http()
    .patch(`/v1${path}`)
    .set(...bearer(owner))
    .send(body);

const product = async (body: Record<string, unknown>): Promise<string> =>
  (
    await post(owner, '/products', {
      category: 'servico',
      cost: 0,
      stock: null,
      durationMinutes: 540,
      serviceLine: 'creche',
      occupiesSlot: true,
      ...body,
    }).expect(201)
  ).body.id as string;

const newPet = async (name: string): Promise<string> =>
  (
    await post(owner, '/clients', {
      name: `Tutor de ${name}`,
      pets: [{ name, species: 'cao' }],
    }).expect(201)
  ).body.pets[0].id as string;

const petWithPlan = async (name: string): Promise<string> => {
  const petId = await newPet(name);
  await post(owner, '/creche/pacotes/vender', { petId, productId: mensalId }).expect(201);
  return petId;
};

const reserve = (petId: string, day: string, extra: Record<string, unknown> = {}) =>
  post(owner, '/creche/vagas/reservar', { petId, day, ...extra });

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  await patch('/account/shop', {
    name: 'Creche Teste',
    opensAt: '08:00',
    closesAt: '19:00',
    businessTypes: ['creche'],
  }).expect(200);
  await product({ name: 'Diária avulsa', price: 8000, billingType: 'diaria' });
  mensalId = await product({
    name: 'Mensal 3x',
    price: 90000,
    billingType: 'mensal',
    daysPerWeek: 3,
  });
  const link: InviteLink = (await post(owner, '/account/invites', { role: 'atendente' }).expect(201))
    .body;
  attendant = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({
        token: link.token,
        name: 'Carla',
        email: uniqueEmail('atendente'),
        password: PASSWORD,
      })
      .expect(201)
  ).body;
});
afterAll(async () => ctx.app.close());

describe('mensal de 3 dias', () => {
  it('o 4º dia da semana só entra como diária avulsa, e o cancelamento devolve o dia', async () => {
    const petId = await petWithPlan('Thor');
    for (const day of ['2026-11-16', '2026-11-17', '2026-11-18'])
      await reserve(petId, day).expect(201);

    const info = (
      await ctx
        .http()
        .get(`/v1/creche/vagas/pet/${petId}?day=2026-11-19`)
        .set(...bearer(owner))
        .expect(200)
    ).body as ReservePet;
    expect(info.plan).toEqual({ used: 3, limit: 3, dayIncluded: false });

    const refused = await reserve(petId, '2026-11-19').expect(409);
    expect(refused.body.code).toBe('WEEKLY_LIMIT');
    await reserve(petId, '2026-11-19', { single: true }).expect(201);

    const monday = await ctx.prisma.appointment.findFirstOrThrow({
      where: { petId, planCoverage: true },
      orderBy: { startsAt: 'asc' },
    });
    await post(owner, `/appointments/${monday.id}/status`, { status: 'cancelado' }).expect(201);
    await reserve(petId, '2026-11-20').expect(201);
  });

  it('duas reservas ao mesmo tempo para a última vaga do plano: só uma entra pelo plano', async () => {
    const petId = await petWithPlan('Mel');
    for (const day of ['2026-11-16', '2026-11-17']) await reserve(petId, day).expect(201);

    const both = await Promise.all([reserve(petId, '2026-11-18'), reserve(petId, '2026-11-19')]);

    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await ctx.prisma.appointment.count({ where: { petId, planCoverage: true } })).toBe(3);
  });
});

describe('quem confirma', () => {
  it('atendente sem permissão vê quem chamar e recebe 403', async () => {
    const petId = await newPet('Luna');
    await reserve(petId, '2026-11-23').expect(201);
    const appt = await ctx.prisma.appointment.findFirstOrThrow({ where: { petId } });
    await patch('/account/rules', { attendantCanConfirm: false }).expect(200);

    const access = await ctx
      .http()
      .get('/v1/account/rules/confirmacao')
      .set(...bearer(attendant))
      .expect(200);
    expect(access.body).toEqual({ canConfirm: false, approvers: ['Dona'] });
    await post(attendant, `/appointments/${appt.id}/status`, { status: 'confirmado' }).expect(403);
    const id = '00000000-0000-4000-8000-000000000000';
    await post(attendant, `/creche/pedidos/${id}/confirmar`).expect(403);
    await post(attendant, `/creche/pedidos/${id}/mudanca`).expect(403);
    await post(attendant, `/creche/pedidos/${id}/recusar`).expect(403);
    await post(owner, `/appointments/${appt.id}/status`, { status: 'confirmado' }).expect(201);
  });
});

import type {
  AuthResponse,
  InviteLink,
  QuoteOptions,
  ReservePet,
  TutorMe,
  TutorSession,
  VagasDayDetail,
  VagasWeek,
} from '@petsystem/contracts';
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

    // PET-115: na lista do dia a avulsa não aparece como "Mensal".
    const label = async (day: string) =>
      (
        (
          await ctx
            .http()
            .get(`/v1/creche/vagas/dia/${day}`)
            .set(...bearer(owner))
            .expect(200)
        ).body as VagasDayDetail
      ).rows.find((r) => r.petId === petId)?.packageLabel;
    expect(await label('2026-11-19')).toBe('Diária avulsa');
    expect(await label('2026-11-18')).toMatch(/^Mensal · vale até \d{2}\/\d{2}$/);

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

describe('mensal pela agenda', () => {
  const at = (day: string) => `${day}T11:00:00.000Z`;

  const setup = async (name: string) => {
    const petId = await petWithPlan(name);
    const { clientId } = await ctx.prisma.pet.findUniqueOrThrow({
      where: { id: petId },
      select: { clientId: true },
    });
    const { id: serviceId } = await ctx.prisma.product.findFirstOrThrow({
      where: { shopId: owner.shop.id, name: 'Diária avulsa' },
      select: { id: true },
    });
    const book = (day: string, extra: Record<string, unknown> = {}) =>
      post(owner, '/appointments', {
        clientId,
        petId,
        serviceId,
        startsAt: at(day),
        ...extra,
      });
    return { petId, book };
  };

  it('o 4º dia por POST /appointments só entra com a diária avulsa aceita', async () => {
    const { petId, book } = await setup('Nina');
    for (const day of ['2026-11-16', '2026-11-17', '2026-11-18']) await book(day).expect(201);

    const refused = await book('2026-11-19').expect(409);
    expect(refused.body.code).toBe('WEEKLY_LIMIT');
    expect(await ctx.prisma.appointment.count({ where: { petId } })).toBe(3);

    const accepted = await book('2026-11-19', { single: true }).expect(201);
    const saved = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: accepted.body.id as string },
    });
    expect(saved.planCoverage).toBe(false);
  });

  it('remarcar para uma semana cheia pede o aceite; dentro da própria semana não', async () => {
    const { petId, book } = await setup('Bob');
    for (const day of ['2026-11-16', '2026-11-17', '2026-11-18']) await book(day).expect(201);
    const next = (await book('2026-11-23').expect(201)).body.id as string;
    const move = (id: string, day: string, extra: Record<string, unknown> = {}) =>
      ctx
        .http()
        .patch(`/v1/appointments/${id}`)
        .set(...bearer(owner))
        .send({ startsAt: at(day), ...extra });

    const refused = await move(next, '2026-11-19').expect(409);
    expect(refused.body.code).toBe('WEEKLY_LIMIT');
    await move(next, '2026-11-19', { single: true }).expect(200);

    const covered = await ctx.prisma.appointment.findFirstOrThrow({
      where: { petId, planCoverage: true },
      orderBy: { startsAt: 'asc' },
    });
    await move(covered.id, '2026-11-20').expect(200);
    const info = (
      await ctx
        .http()
        .get(`/v1/creche/vagas/pet/${petId}?day=2026-11-20&appointmentId=${covered.id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as ReservePet;
    expect(info.plan).toEqual({ used: 2, limit: 3, dayIncluded: false });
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
    await post(attendant, `/creche/pedidos/${id}/recusar`, { reason: 'Sem vaga' }).expect(403);
    await post(owner, `/appointments/${appt.id}/status`, { status: 'confirmado' }).expect(201);
  });
});

describe('pedido do tutor', () => {
  // 14/11/2026 é um sábado.
  const saturday = '2026-11-14';

  async function tutor(slug: string) {
    const email = uniqueEmail('tutor');
    await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
    const code = ctx.mailer.lastCode(email)!;
    const session = (
      await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)
    ).body as TutorSession;
    const phone = '(48) 99999-1111'; // scan-allow: telefone falso de teste
    const token = (
      await ctx
        .http()
        .post('/v1/tutor/profile')
        .set('Authorization', `Bearer ${session.token}`)
        .send({ name: 'Ana Souza', phone, pet: { name: 'Bidu', species: 'cao' } })
        .expect(200)
    ).body.token as string;
    const auth = `Bearer ${token}`;
    const me = (await ctx.http().get('/v1/tutor/me').set('Authorization', auth).expect(200))
      .body as TutorMe;
    return { auth, petId: me.pets[0]!.id };
  }

  it('dia da semana sem van não é oferecido, e a API recusa o pedido com transporte', async () => {
    const slug = `regras-${Date.now().toString(36)}`;
    await patch('/account/booking', { slug, bookingEnabled: true }).expect(200);
    const transportId = await product({
      name: 'Transporte',
      price: 3000,
      billingType: 'transporte',
      serviceLine: 'transporte',
      occupiesSlot: false,
    });
    await patch('/account/rules', { vanWeekdays: [1, 2, 3, 4, 5] }).expect(200);
    const a = await tutor(slug);

    const options = (
      await ctx.http().get('/v1/tutor/reservas/opcoes').set('Authorization', a.auth).expect(200)
    ).body as QuoteOptions;
    expect(options.noVanDays).toContain(saturday);

    const order = {
      petId: a.petId,
      kind: 'creche',
      startDay: saturday,
      days: [saturday],
      transportId,
      ida: true,
    };
    await ctx
      .http()
      .post('/v1/tutor/reservas/pedidos')
      .set('Authorization', a.auth)
      .send(order)
      .expect(409);
  });

  it('van zerada na exceção de uma data tira o dia das opções, mesmo sem a regra dos dias (PET-115)', async () => {
    const slug = `excecao-${Date.now().toString(36)}`;
    await patch('/account/booking', { slug, bookingEnabled: true }).expect(200);
    const monday = '2026-11-16';
    await post(owner, '/capacity/exceptions', { day: monday, transportSeats: 0 }).expect(201);
    const a = await tutor(slug);

    const options = (
      await ctx.http().get('/v1/tutor/reservas/opcoes').set('Authorization', a.auth).expect(200)
    ).body as QuoteOptions;
    expect(options.noVanDays).toContain(monday);
  });
});

describe('PET-116 encaixe pela Agenda de vagas', () => {
  const day = '2026-12-07';
  const week = async (s: AuthResponse) =>
    (
      await ctx
        .http()
        .get(`/v1/creche/vagas?from=${day}`)
        .set(...bearer(s))
        .expect(200)
    ).body as VagasWeek;

  it('ligado de partida: o dono confirma, o atendente não; desligado, só a espera', async () => {
    await post(owner, '/capacity/exceptions', { day, daycareCapacity: 1 }).expect(201);
    await reserve(await newPet('Primeiro'), day).expect(201);
    const petId = await newPet('Segundo');

    const open = async (s: AuthResponse) => (await week(s)).days[0]!.canOverbook;
    expect(await open(owner)).toBe(true);
    expect(await open(attendant)).toBe(false);
    await reserve(petId, day).expect(409);
    await post(attendant, '/creche/vagas/reservar', {
      petId,
      day,
      confirmOverCapacity: true,
    }).expect(403);
    await reserve(petId, day, { confirmOverCapacity: true }).expect(201);
    const saved = await ctx.prisma.appointment.findFirstOrThrow({ where: { petId } });
    expect(saved.overCapacity).toBe(true);

    // Limite 1 a 110%: o teto é 2, então o 3º não entra nem confirmando.
    const third = await newPet('Terceiro');
    expect(await open(owner)).toBe(false);
    const barred = await reserve(third, day, { confirmOverCapacity: true }).expect(409);
    expect(barred.body.message).toContain('teto de encaixe');
    // Toda semana: barrado no dia confirmado, não sobra reserva fixa.
    await reserve(third, day, { repeat: 'semana', confirmOverCapacity: true }).expect(409);
    expect(await ctx.prisma.fixedReservation.count({ where: { petId: third } })).toBe(0);
    expect(await ctx.prisma.appointment.count({ where: { petId: third } })).toBe(0);

    await patch('/account/rules', { overbookOnVagas: false }).expect(200);
    expect(await open(owner)).toBe(false);
    await reserve(third, day, { confirmOverCapacity: true }).expect(409);
    await reserve(third, day, { waitlist: true }).expect(201);
    expect(await ctx.prisma.appointment.count({ where: { petId: third } })).toBe(0);
  });

  it('com 100% não há encaixe', async () => {
    const full = '2026-12-09';
    await patch('/account/rules', { overbookOnVagas: true, overbookPercent: 100 }).expect(200);
    await post(owner, '/capacity/exceptions', { day: full, daycareCapacity: 1 }).expect(201);
    await reserve(await newPet('Cheio'), full).expect(201);
    const petId = await newPet('Barrado');

    await reserve(petId, full, { confirmOverCapacity: true }).expect(409);
    expect(await ctx.prisma.appointment.count({ where: { petId } })).toBe(0);
    await patch('/account/rules', { overbookPercent: 110 }).expect(200);
  });
});

describe('PET-116 validade do mensal', () => {
  const expiresAfter = async (petId: string) => {
    const p = await ctx.prisma.packagePurchase.findFirstOrThrow({ where: { petId } });
    return Math.round((p.expiresAt!.getTime() - p.purchasedAt.getTime()) / 86_400_000);
  };

  it('vale 30 dias de partida; mudar no serviço vale só para as próximas vendas', async () => {
    const before = await petWithPlan('Antes');
    await ctx
      .http()
      .patch(`/v1/products/${mensalId}`)
      .set(...bearer(owner))
      .send({ validityDays: 45 })
      .expect(200);
    const after = await petWithPlan('Depois');

    expect(await expiresAfter(before)).toBe(30);
    expect(await expiresAfter(after)).toBe(45);
  });
});

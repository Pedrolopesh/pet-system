import type {
  AuthResponse,
  CapacityException,
  DayOccupancy,
  InviteLink,
  TutorSession,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let gerente: AuthResponse;
let atendente: AuthResponse;
let slug: string;

// O relógio de teste está em 10/11/2026 às 12h de Brasília. Cada cenário usa o seu dia, para um
// não depender da ocupação do outro. 25/12/2026 é uma sexta (feriado).
const DAY = '2026-12-25';
const FULL_DAY = '2026-12-21';
const CANCEL_DAY = '2026-12-22';
const VAN_DAY = '2026-12-23';
const NO_VAN_DAY = '2026-12-29';
const RACE_DAY = '2026-12-30';
const at = (day: string, hhmm: string) => `${day}T${hhmm}:00-03:00`;
// 13/11/2026 é uma sexta e 15/11 um domingo.
const FRIDAY = '2026-11-13';
const SUNDAY = '2026-11-15';

let diaria: string;
let pernoite: string;
let banho: string;
let cliente: string;
let pet: string;
const pool: { clientId: string; petId: string }[] = [];
let poolNext = 0;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `creche-${owner.shop.id.slice(0, 8)}`;
  // Janela de 90 dias: o portal só aceita datas dentro dela.
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true, bookingWindowDays: 90 })
    .expect(200);
  const c = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name: 'Ana', pets: [{ name: 'Thor', species: 'cao' }] })
    .expect(201);
  cliente = c.body.id;
  pet = c.body.pets[0].id;
  // Pets de sobra para as reservas dos testes (a API aceita no máximo 20 por tutor).
  for (let n = 0; n < 6; n++) {
    const many = await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({
        name: `Tutor ${n}`,
        pets: Array.from({ length: 20 }, (_, i) => ({ name: `Pet ${n}-${i}`, species: 'cao' })),
      })
      .expect(201);
    for (const p of many.body.pets) pool.push({ clientId: many.body.id, petId: p.id });
  }

  const service = (name: string, body: Record<string, unknown>) =>
    ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name, category: 'servico', price: 5000, cost: 1000, stock: null, ...body })
      .expect(201)
      .then((r) => r.body.id as string);
  // Diária e pernoite ligam "ocupa vaga"; transporte é o serviço de transporte da loja.
  diaria = await service('Diária', {
    billingType: 'diaria',
    serviceLine: 'creche',
    occupiesSlot: true,
    durationMinutes: 540,
    onlineBooking: true,
  });
  pernoite = await service('Pernoite', {
    billingType: 'pernoite',
    serviceLine: 'hospedagem',
    occupiesSlot: true,
  });
  // Serviço de transporte da loja (PET-3): o preço do atendimento "com transporte" vem dele.
  await service('Transporte', { billingType: 'transporte', serviceLine: 'transporte', price: 2500 });
  banho = await service('Banho', { durationMinutes: 60, onlineBooking: true, performerRole: 'banho' });
});
afterAll(async () => ctx.app.close());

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

/** Reserva no balcão (sem profissional: não esbarra no conflito de horário). */
const book = (session: AuthResponse, body: Record<string, unknown>) => {
  // Cada reserva é de um pet novo: o mesmo pet não tem duas diárias no mesmo dia (PET-153).
  const own = body.petId ? { clientId: cliente, petId: body.petId } : pool[poolNext++]!;
  return ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(session))
    .send({ ...own, serviceId: diaria, employeeId: null, ...body });
};

const setStatus = (id: string, status: string, session: AuthResponse = owner) =>
  ctx
    .http()
    .post(`/v1/appointments/${id}/status`)
    .set(...bearer(session))
    .send({ status });

const setLimits = (body: Record<string, unknown>, session: AuthResponse = owner) =>
  ctx.http().patch('/v1/capacity/settings').set(...bearer(session)).send({ confirm: true, ...body });

/**
 * Preparo de cenário: grava os limites direto no banco, sem a regra do PET-245 (limite não pode
 * ficar abaixo das reservas já feitas), porque os testes deste arquivo compartilham a loja e
 * reservas de um teste ficam para o seguinte.
 */
const seedLimits = (body: Record<string, number | null>) =>
  ctx.prisma.shop.update({ where: { id: owner.shop.id }, data: body });

const exception = (body: Record<string, unknown>, session: AuthResponse = owner) =>
  ctx.http().post('/v1/capacity/exceptions').set(...bearer(session)).send(body);

const occupancy = async (session: AuthResponse, from: string, days = 1): Promise<DayOccupancy[]> =>
  (
    await ctx
      .http()
      .get(`/v1/capacity/occupancy?from=${from}&days=${days}`)
      .set(...bearer(session))
      .expect(200)
  ).body;

/** Entra no portal por código e completa o cadastro se for um e-mail novo. */
const tutorLogin = async (email = uniqueEmail('tutor')): Promise<{ token: string; petId: string }> => {
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  let session = (
    await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  if (!session.registered) {
    session = (
      await ctx
        .http()
        .post('/v1/tutor/profile')
        .set('Authorization', `Bearer ${session.token}`)
        .send({ name: 'Rita Tutora', phone: '(48) 99999-1111', pet: { name: 'Bidu', species: 'cao' } }) // scan-allow: telefone falso de teste
        .expect(200)
    ).body;
  }
  const me = (
    await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${session.token}`).expect(200)
  ).body as { pets: { id: string }[] };
  return { token: session.token, petId: me.pets[0]!.id };
};

const tutorBook = (token: string, petId: string, day: string, body: Record<string, unknown> = {}) =>
  ctx
    .http()
    .post('/v1/tutor/appointments')
    .set('Authorization', `Bearer ${token}`)
    .send({ petId, serviceId: diaria, startsAt: at(day, '09:00'), ...body });

/** Atendimentos do dia, como a agenda os lista. */
const dayList = async (day: string) =>
  (
    await ctx
      .http()
      .get(`/v1/appointments?from=${day}`)
      .set(...bearer(owner))
      .expect(200)
  ).body as {
    id: string;
    withTransport: boolean;
    transportPrice: number | null;
    service: { id: string };
  }[];

describe('vagas e transporte por dia', () => {
  it('limites: dono edita, atendente recebe 403, todos veem', async () => {
    gerente ??= await member('gerente');
    atendente ??= await member('atendente');
    expect((await ctx.http().get('/v1/capacity/settings').set(...bearer(owner)).expect(200)).body).toEqual({
      daycareCapacity: null,
      boardingCapacity: null,
      transportSeats: null,
    });
    const set = await setLimits({ daycareCapacity: 20, boardingCapacity: 8, transportSeats: 6 }).expect(200);
    expect(set.body).toEqual({ daycareCapacity: 20, boardingCapacity: 8, transportSeats: 6 });
    const forbidden = await setLimits({ daycareCapacity: 30 }, atendente).expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
    const seen = await ctx.http().get('/v1/capacity/settings').set(...bearer(atendente)).expect(200);
    expect(seen.body).toMatchObject({ daycareCapacity: 20 });
    // Gerente também edita.
    await setLimits({ daycareCapacity: 20 }, gerente).expect(200);
  });

  it('21ª diária com 20 vagas: 409 no balcão e no portal, nada gravado', async () => {
    for (let i = 0; i < 20; i++) {
      await book(atendente, { startsAt: at(FULL_DAY, '09:00') }).expect(201);
    }
    const balcao = await book(atendente, { startsAt: at(FULL_DAY, '09:00') }).expect(409);
    expect(balcao.body.code).toBe('CAPACITY_FULL');
    expect(JSON.stringify(balcao.body.details)).toContain('21/20');

    const { token, petId } = await tutorLogin();
    const portal = await tutorBook(token, petId, FULL_DAY).expect(409);
    expect(portal.body.code).toBe('CAPACITY_FULL');

    const [day] = await occupancy(owner, FULL_DAY);
    expect(day!.daycare).toEqual({ used: 20, limit: 20 });
    expect(
      await ctx.prisma.appointment.count({
        where: { shopId: owner.shop.id, serviceId: diaria, startsAt: { gte: new Date(at(FULL_DAY, '00:00')), lt: new Date(at('2026-12-22', '00:00')) } },
      }),
    ).toBe(20);
  });

  it('gerente encaixa a 21ª com a confirmação; sem confirmação, 409; atendente não encaixa', async () => {
    const semConfirmacao = await book(gerente, { startsAt: at(FULL_DAY, '09:00') }).expect(409);
    expect(semConfirmacao.body.code).toBe('CAPACITY_FULL');
    const atendenteConfirmou = await book(atendente, {
      startsAt: at(FULL_DAY, '09:00'),
      confirmOverCapacity: true,
    }).expect(403);
    expect(atendenteConfirmou.body.code).toBe('FORBIDDEN');

    const encaixada = await book(gerente, {
      startsAt: at(FULL_DAY, '09:00'),
      confirmOverCapacity: true,
    }).expect(201);
    expect(encaixada.body).toMatchObject({
      overCapacity: true,
      overCapacityBy: gerente.user.id,
      withTransport: false,
    });
    expect(encaixada.body.overCapacityAt).toBeTruthy();
    const [day] = await occupancy(owner, FULL_DAY);
    expect(day!.daycare).toEqual({ used: 21, limit: 20 });
  });

  it('banho não conta vaga: 3 banhos não mudam a ocupação', async () => {
    for (const hour of ['09:00', '10:00', '11:00']) {
      await ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId: cliente,
          petId: pet,
          serviceId: banho,
          employeeId: null,
          startsAt: at(FULL_DAY, hour),
        })
        .expect(201);
    }
    const [day] = await occupancy(owner, FULL_DAY);
    expect(day!.daycare).toEqual({ used: 21, limit: 20 });
  });

  it('cancelar devolve a vaga e o lugar na hora', async () => {
    await seedLimits({ daycareCapacity: 20, transportSeats: 2 });
    await book(owner, { startsAt: at(CANCEL_DAY, '09:00'), withTransport: true }).expect(201);
    const segunda = await book(owner, { startsAt: at(CANCEL_DAY, '09:00'), withTransport: true }).expect(201);
    // Van cheia: a terceira com transporte é recusada.
    const cheia = await book(owner, { startsAt: at(CANCEL_DAY, '09:00'), withTransport: true }).expect(409);
    expect(cheia.body.code).toBe('TRANSPORT_FULL');
    const [antes] = await occupancy(owner, CANCEL_DAY);
    expect(antes!.daycare.used).toBe(2);
    expect(antes!.transport).toEqual({ used: 2, limit: 2 });

    await setStatus(segunda.body.id, 'cancelado').expect(201);
    const [depois] = await occupancy(owner, CANCEL_DAY);
    expect(depois!.daycare.used).toBe(1);
    expect(depois!.transport).toEqual({ used: 1, limit: 2 });
    // Com o lugar devolvido, a reserva com transporte passa.
    await book(owner, { startsAt: at(CANCEL_DAY, '09:00'), withTransport: true }).expect(201);
  });

  it('exceção em 25/12 com creche 0 recusa qualquer diária; com 12 limita o dia', async () => {
    await seedLimits({ daycareCapacity: 20, transportSeats: 6 });
    const fechada = await exception({ day: DAY, daycareCapacity: 0, note: 'Feriado' }).expect(201);
    const recusada = await book(owner, { startsAt: at(DAY, '09:00') }).expect(409);
    expect(recusada.body.code).toBe('CAPACITY_FULL');
    const { token, petId } = await tutorLogin();
    const portal = await tutorBook(token, petId, DAY).expect(409);
    expect(portal.body.code).toBe('CAPACITY_FULL');

    const id = (fechada.body as CapacityException).id;
    const editada = await ctx
      .http()
      .patch(`/v1/capacity/exceptions/${id}`)
      .set(...bearer(owner))
      .send({ daycareCapacity: 12 })
      .expect(200);
    expect(editada.body).toMatchObject({ day: DAY, daycareCapacity: 12 });
    const [day] = await occupancy(owner, DAY);
    expect(day!.daycare.limit).toBe(12);
    for (let i = 0; i < 12; i++) await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);
    await book(owner, { startsAt: at(DAY, '09:00') }).expect(409);

    // Exceção só no transporte: a creche volta ao número fixo e a van fica fechada.
    await ctx
      .http()
      .patch(`/v1/capacity/exceptions/${id}`)
      .set(...bearer(owner))
      .send({ daycareCapacity: null, transportSeats: 0 })
      .expect(200);
    const semTransporte = await book(owner, { startsAt: at(DAY, '09:00'), withTransport: true }).expect(409);
    expect(semTransporte.body.code).toBe('TRANSPORT_FULL');
    await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);

    // Remover a exceção volta ao número fixo.
    await ctx.http().delete(`/v1/capacity/exceptions/${id}`).set(...bearer(owner)).expect(200);
    const [depois] = await occupancy(owner, DAY);
    expect(depois!.exception).toBeNull();
    expect(depois!.daycare.limit).toBe(20);
    expect(depois!.transport.limit).toBe(6);
  });

  it('exceção duplicada no mesmo dia é recusada', async () => {
    await exception({ day: '2026-12-24', daycareCapacity: 10 }).expect(201);
    const duplicada = await exception({ day: '2026-12-24', daycareCapacity: 5 }).expect(409);
    expect(duplicada.body.code).toBe('EXCEPTION_EXISTS');
  });

  it('atendente não cadastra exceção', async () => {
    const forbidden = await exception({ day: '2026-12-26' }, atendente).expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
  });

  it('van de 6 lugares: o 7º com transporte recebe 409; sem limite não recusa', async () => {
    await seedLimits({ daycareCapacity: null, transportSeats: 6 });
    for (let i = 0; i < 6; i++) {
      await book(owner, { startsAt: at(VAN_DAY, '09:00'), withTransport: true }).expect(201);
    }
    const seventh = await book(owner, { startsAt: at(VAN_DAY, '09:00'), withTransport: true }).expect(409);
    expect(seventh.body.code).toBe('TRANSPORT_FULL');
    // A van cheia não fecha a creche: a diária sem transporte passa.
    await book(owner, { startsAt: at(VAN_DAY, '09:00') }).expect(201);
    // Preço do transporte gravado na reserva, em centavos.
    const comTransporte = (await dayList(VAN_DAY)).filter((a) => a.withTransport);
    expect(comTransporte).toHaveLength(6);
    expect(comTransporte.every((a) => a.transportPrice === 2500)).toBe(true);
    // Sem limite de lugares (vazio), não há recusa.
    await setLimits({ transportSeats: null }).expect(200);
    await book(owner, { startsAt: at(VAN_DAY, '09:00'), withTransport: true }).expect(201);
  });

  it('exceção com transporte 0 recusa toda reserva com transporte', async () => {
    await seedLimits({ daycareCapacity: null, transportSeats: 6 });
    await exception({ day: NO_VAN_DAY, transportSeats: 0 }).expect(201);
    const recusada = await book(owner, { startsAt: at(NO_VAN_DAY, '09:00'), withTransport: true }).expect(409);
    expect(recusada.body.code).toBe('TRANSPORT_FULL');
    // Sem transporte, a creche continua aberta.
    await book(owner, { startsAt: at(NO_VAN_DAY, '09:00') }).expect(201);
  });

  it('hospedagem de sexta a domingo: noites de sexta e sábado; transporte na entrada e na saída', async () => {
    await setLimits({ daycareCapacity: null, boardingCapacity: 8, transportSeats: 8 }).expect(200);
    const stay = (body: Record<string, unknown> = {}) =>
      ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId: cliente,
          petId: pet,
          serviceId: pernoite,
          employeeId: null,
          startsAt: at(FRIDAY, '09:00'),
          endsAt: at(SUNDAY, '18:00'),
          ...body,
        });

    const first = await stay().expect(201);
    const [fri] = await occupancy(owner, FRIDAY, 3);
    expect(fri!.boarding).toEqual({ used: 1, limit: 8 });
    expect(fri!.transport).toEqual({ used: 0, limit: 8 });

    // Com transporte (ao remarcar): 1 lugar na entrada (sexta) e 1 na saída (domingo).
    const withTransport = await ctx
      .http()
      .patch(`/v1/appointments/${first.body.id}`)
      .set(...bearer(owner))
      .send({ withTransport: true })
      .expect(200);
    expect(withTransport.body.withTransport).toBe(true);
    const dias = await occupancy(owner, FRIDAY, 3);
    expect(dias[0]!.boarding).toEqual({ used: 1, limit: 8 });
    expect(dias[1]!.boarding).toEqual({ used: 1, limit: 8 });
    expect(dias[2]!.boarding).toEqual({ used: 0, limit: 8 });
    expect(dias[0]!.transport).toEqual({ used: 1, limit: 8 });
    expect(dias[1]!.transport).toEqual({ used: 0, limit: 8 });
    expect(dias[2]!.transport).toEqual({ used: 1, limit: 8 });

    // Mais 7 hospedagens enchem as 8 vagas de sexta e de sábado.
    for (let i = 1; i < 8; i++) await stay().expect(201);
    const cheia = await occupancy(owner, FRIDAY, 3);
    expect(cheia[0]!.boarding).toEqual({ used: 8, limit: 8 });
    expect(cheia[1]!.boarding).toEqual({ used: 8, limit: 8 });
    expect(cheia[2]!.boarding).toEqual({ used: 0, limit: 8 });
    const nona = await stay().expect(409);
    expect(nona.body.code).toBe('CAPACITY_FULL');
  });

  it('duas reservas simultâneas na última vaga: só uma grava', async () => {
    await seedLimits({ daycareCapacity: 1, boardingCapacity: null, transportSeats: null });
    const results = await Promise.all([
      book(owner, { startsAt: at(RACE_DAY, '09:00') }),
      book(owner, { startsAt: at(RACE_DAY, '09:00') }),
      book(owner, { startsAt: at(RACE_DAY, '09:00') }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const [day] = await occupancy(owner, RACE_DAY);
    expect(day!.daycare.used).toBe(1);
  });

  it('outra loja não vê a configuração nem a ocupação', async () => {
    const intruder = await signup(ctx);
    const settings = await ctx.http().get('/v1/capacity/settings').set(...bearer(intruder)).expect(200);
    expect(settings.body).toEqual({ daycareCapacity: null, boardingCapacity: null, transportSeats: null });
    const ocupacao = await occupancy(intruder, FULL_DAY);
    expect(ocupacao[0]).toMatchObject({ daycare: { used: 0 }, transport: { used: 0 } });
    const excecoes = await ctx.http().get('/v1/capacity/exceptions').set(...bearer(intruder)).expect(200);
    expect(excecoes.body).toEqual([]);

    // Editar a configuração só mexe na loja de quem edita.
    await setLimits({ daycareCapacity: 99 }, intruder).expect(200);
    const doDono = await ctx.http().get('/v1/capacity/settings').set(...bearer(owner)).expect(200);
    expect(doDono.body).toMatchObject({ daycareCapacity: 1 });

    // E não apaga a exceção de outra loja.
    const lista = (
      await ctx.http().get('/v1/capacity/exceptions').set(...bearer(owner)).expect(200)
    ).body as CapacityException[];
    expect(lista.length).toBeGreaterThan(0);
    await ctx
      .http()
      .delete(`/v1/capacity/exceptions/${lista[0]!.id}`)
      .set(...bearer(intruder))
      .expect(404);
  });
});

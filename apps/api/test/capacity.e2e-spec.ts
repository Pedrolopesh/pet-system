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

// 25/12/2026 é uma quinta; o relógio de teste está em 10/11/2026 às 12h de Brasília.
const DAY = '2026-12-25';
const at = (day: string, hhmm: string) => `${day}T${hhmm}:00-03:00`;
const FRIDAY = '2026-11-13';
const SUNDAY = '2026-11-15';

let diaria: string;
let pernoite: string;
let banho: string;
let cliente: string;
let pet: string;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `creche-${owner.shop.id.slice(0, 8)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  const c = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name: 'Ana', pets: [{ name: 'Thor', species: 'cao' }] })
    .expect(201);
  cliente = c.body.id;
  pet = c.body.pets[0].id;

  const service = (name: string, body: Record<string, unknown>) =>
    ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name, category: 'servico', price: 5000, cost: 1000, stock: null, ...body })
      .expect(201)
      .then((r) => r.body.id as string);
  // Diária e pernoite ligam "ocupa vaga"; transporte é o serviço de transporte da loja.
  diaria = await service('Diária', { billingType: 'diaria', serviceLine: 'creche', occupiesSlot: true, durationMinutes: 540 });
  pernoite = await service('Pernoite', { billingType: 'pernoite', serviceLine: 'hospedagem', occupiesSlot: true });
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
const book = (session: AuthResponse, body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(session))
    .send({ clientId: cliente, petId: pet, serviceId: diaria, employeeId: null, ...body });

const setStatus = (id: string, status: string, session: AuthResponse = owner) =>
  ctx
    .http()
    .post(`/v1/appointments/${id}/status`)
    .set(...bearer(session))
    .send({ status });

const setLimits = (body: Record<string, unknown>, session: AuthResponse = owner) =>
  ctx.http().patch('/v1/capacity/settings').set(...bearer(session)).send(body);

const exception = (body: Record<string, unknown>, session: AuthResponse = owner) =>
  ctx.http().post('/v1/capacity/exceptions').set(...bearer(session)).send(body);

const occupancy = async (session: AuthResponse, from = DAY, days = 1): Promise<DayOccupancy[]> =>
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
        .send({ name: 'Rita Tutora', phone: '(48) 99999-1111', pet: { name: 'Bidu', species: 'cao' } })
        .expect(200)
    ).body;
  }
  const me = (
    await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${session.token}`).expect(200)
  ).body as { pets: { id: string }[] };
  return { token: session.token, petId: me.pets[0]!.id };
};

const tutorBook = (token: string, petId: string, body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/tutor/appointments')
    .set('Authorization', `Bearer ${token}`)
    .send({ petId, serviceId: diaria, startsAt: at(DAY, '09:00'), ...body });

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
      await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);
    }
    const balcao = await book(owner, { startsAt: at(DAY, '09:00') }).expect(409);
    expect(balcao.body.code).toBe('CAPACITY_FULL');
    expect(JSON.stringify(balcao.body.details)).toContain('21/20');

    const { token, petId } = await tutorLogin();
    const portal = await tutorBook(token, petId, {}).expect(409);
    expect(portal.body.code).toBe('CAPACITY_FULL');

    const [day] = await occupancy(owner);
    expect(day!.daycare).toEqual({ used: 20, limit: 20 });
    expect(
      await ctx.prisma.appointment.count({ where: { shopId: owner.shop.id, serviceId: diaria } }),
    ).toBe(20);
  });

  it('gerente encaixa a 21ª com a confirmação; sem confirmação, 409', async () => {
    const semConfirmacao = await book(gerente, { startsAt: at(DAY, '09:00') }).expect(409);
    expect(semConfirmacao.body.code).toBe('CAPACITY_FULL');
    const atendenteConfirmou = await book(atendente, {
      startsAt: at(DAY, '09:00'),
      confirmOverCapacity: true,
    }).expect(403);
    expect(atendenteConfirmou.body.code).toBe('FORBIDDEN');

    const encaixada = await book(gerente, {
      startsAt: at(DAY, '09:00'),
      confirmOverCapacity: true,
    }).expect(201);
    expect(encaixada.body).toMatchObject({
      overCapacity: true,
      overCapacityBy: gerente.user.id,
      withTransport: false,
    });
    expect(encaixada.body.overCapacityAt).toBeTruthy();
    const [day] = await occupancy(owner);
    expect(day!.daycare).toEqual({ used: 21, limit: 20 });
  });

  it('banho não conta vaga: 3 banhos não mudam a ocupação', async () => {
    for (const hour of ['09:00', '10:00', '11:00']) {
      await ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({ clientId: cliente, petId: pet, serviceId: banho, employeeId: null, startsAt: at(DAY, hour) })
        .expect(201);
    }
    const [day] = await occupancy(owner);
    expect(day!.daycare).toEqual({ used: 21, limit: 20 });
  });

  it('cancelar devolve a vaga e o lugar na hora', async () => {
    const extra = await book(owner, { startsAt: at(DAY, '09:00'), withTransport: true }).expect(409);
    expect(extra.body.code).toBe('TRANSPORT_FULL');
    // Cancela uma das diárias e o lugar some na hora.
    const list = await ctx
      .http()
      .get(`/v1/appointments?from=${DAY}`)
      .set(...bearer(owner))
      .expect(200);
    const diariaDoDia = (list.body as { id: string; service: { id: string }[] }[]).find(
      (a) => a.service[0]?.id === diaria,
    )!;
    await setStatus(diariaDoDia.id, 'cancelado').expect(201);
    const [day] = await occupancy(owner);
    expect(day!.daycare).toEqual({ used: 20, limit: 20 });
    // Com a vaga devolvida, a 21ª passa sem encaixe.
    await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);
  });

  it('exceção em 25/12 com creche 0 recusa qualquer diária; com 12 limita o dia', async () => {
    const fechada = await exception({ day: DAY, daycareCapacity: 0, note: 'Feriado' }).expect(201);
    const recusada = await book(owner, { startsAt: at(DAY, '09:00') }).expect(409);
    expect(recusada.body.code).toBe('CAPACITY_FULL');
    const { token, petId } = await tutorLogin();
    await tutorBook(token, petId, {}).expect(409);

    const editada = await ctx
      .http()
      .patch(`/v1/capacity/exceptions/${(fechada.body as CapacityException).id}`)
      .set(...bearer(owner))
      .send({ daycareCapacity: 12 })
      .expect(200);
    expect(editada.body).toMatchObject({ day: DAY, daycareCapacity: 12 });
    const [day] = await occupancy(owner);
    expect(day!.daycare.limit).toBe(12);

    // Exceção só no transporte: a creche continua aberta.
    await ctx.http().patch(`/v1/capacity/exceptions/${(fechada.body as CapacityException).id}`).set(...bearer(owner)).send({ daycareCapacity: 20, transportSeats: 0 }).expect(200);
    const semTransporte = await book(owner, { startsAt: at(DAY, '09:00'), withTransport: true }).expect(409);
    expect(semTransporte.body.code).toBe('TRANSPORT_FULL');
    await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);

    // Remover a exceção volta ao número fixo.
    await ctx.http().delete(`/v1/capacity/exceptions/${(fechada.body as CapacityException).id}`).set(...bearer(owner)).expect(200);
    const [depois] = await occupancy(owner);
    expect(depois!.exception).toBeNull();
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
    for (let i = 0; i < 6; i++) {
      await book(owner, { startsAt: at(DAY, '09:00'), withTransport: true }).expect(201);
    }
    const set = await setLimits({ transportSeats: 6 }).expect(200);
    expect(set.body.transportSeats).toBe(6);
    const seventh = await book(owner, { startsAt: at(DAY, '09:00'), withTransport: true }).expect(409);
    expect(seventh.body.code).toBe('TRANSPORT_FULL');
    // Sem limite de creche (vazio), a diária passa mesmo com a van cheia.
    await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);
    // Preço do transporte gravado na reserva, em centavos.
    const list = await ctx.http().get(`/v1/appointments?from=${DAY}`).set(...bearer(owner)).expect(200);
    const comTransporte = (list.body as { withTransport: boolean; transportPrice: number | null }[]).filter(
      (a) => a.withTransport,
    );
    expect(comTransporte).toHaveLength(6);
    expect(comTransporte[0]!.transportPrice).toBe(2500);
  });

  it('exceção com transporte 0 recusa toda reserva com transporte', async () => {
    await exception({ day: DAY, transportSeats: 0 }).expect(201);
    const recusada = await book(owner, { startsAt: at(DAY, '09:00'), withTransport: true }).expect(409);
    expect(recusada.body.code).toBe('TRANSPORT_FULL');
    // Sem transporte, a creche continua aberta.
    await book(owner, { startsAt: at(DAY, '09:00') }).expect(201);
  });

  it('hospedagem de sexta a domingo: noites de sexta e sábado; transporte na entrada e na saída', async () => {
    await setLimits({ daycareCapacity: null, boardingCapacity: 8, transportSeats: 8 }).expect(200);
    // Remove as exceções (se houver) para não atrapalhar.
    const lista = (
      await ctx.http().get('/v1/capacity/exceptions').set(...bearer(owner)).expect(200)
    ).body as CapacityException[];
    for (const ex of lista) {
      await ctx.http().delete(`/v1/capacity/exceptions/${ex.id}`).set(...bearer(owner)).expect(200);
    }

    const stay = (day: string, hhmm: string, endsAt?: string) =>
      ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId: cliente,
          petId: pet,
          serviceId: pernoite,
          employeeId: null,
          startsAt: at(day, hhmm),
          ...(endsAt ? { endsAt: at(day, endsAt) } : {}),
        });
    const first = await stay(FRIDAY, '09:00', '18:00').expect(201);
    const [fri] = await occupancy(owner, FRIDAY, 3);
    expect(fri!.boarding).toEqual({ used: 1, limit: 8 });
    expect(fri!.transport).toEqual({ used: 0, limit: 8 });

    // Com transporte: 1 lugar no dia de entrada e 1 no dia de saída.
    const withTransport = await ctx
      .http()
      .patch(`/v1/appointments/${first.body.id}`)
      .set(...bearer(owner))
      .send({ withTransport: true })
      .expect(200);
    expect(withTransport.body.withTransport).toBe(true);
    const dias = await occupancy(owner, FRIDAY, 3);
    expect(dias[0]!.transport).toEqual({ used: 1, limit: 8 });
    expect(dias[1]!.transport).toEqual({ used: 0, limit: 8 });
    expect(dias[2]!.transport).toEqual({ used: 1, limit: 8 });

    // Hospedagem que ocupa vaga: 1 vaga por noite (sexta e sábado), não no domingo.
    for (let i = 1; i < 8; i++) {
      await ctx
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
        })
        .expect(201);
    }
    const quase = await occupancy(owner, FRIDAY, 3);
    expect(quase[0]!.boarding).toEqual({ used: 8, limit: 8 });
    expect(quase[1]!.boarding).toEqual({ used: 8, limit: 8 });
    expect(quase[2]!.boarding).toEqual({ used: 0, limit: 8 });
    const nona = await ctx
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
      })
      .expect(409);
    expect(nona.body.code).toBe('CAPACITY_FULL');
  });

  it('duas reservas simultâneas na última vaga: só uma grava', async () => {
    await setLimits({ daycareCapacity: 1, boardingCapacity: null, transportSeats: null }).expect(200);
    const results = await Promise.all([
      book(owner, { startsAt: at(DAY, '09:00') }),
      book(owner, { startsAt: at(DAY, '09:00') }),
      book(owner, { startsAt: at(DAY, '09:00') }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const [day] = await occupancy(owner);
    expect(day!.daycare.used).toBe(1);
  });

  it('outra loja não vê a configuração nem a ocupação', async () => {
    const intruder = await signup(ctx);
    const settings = await ctx.http().get('/v1/capacity/settings').set(...bearer(intruder)).expect(200);
    expect(settings.body).toEqual({ daycareCapacity: null, boardingCapacity: null, transportSeats: null });
    const ocupacao = await ctx
      .http()
      .get(`/v1/capacity/occupancy?from=${DAY}`)
      .set(...bearer(intruder))
      .expect(200);
    expect(ocupacao.body[0]).toMatchObject({ daycare: { used: 0 }, transport: { used: 0 } });
    const excecoes = await ctx.http().get('/v1/capacity/exceptions').set(...bearer(intruder)).expect(200);
    expect(excecoes.body).toEqual([]);
    // E não edita a configuração desta loja.
    await setLimits({ daycareCapacity: 99 }, intruder).expect(404);
  });
});
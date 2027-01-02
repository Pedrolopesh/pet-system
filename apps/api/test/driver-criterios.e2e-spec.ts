import type { AuthResponse, CarStatus, DriverInvite, DriverRouteToday, DriverSession } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

/** PET-279: critérios de aceite do motorista (telas 05 a 09), com a loja nova e o padrão dela. */
let ctx: Ctx;
let shopA: AuthResponse;
let shopB: AuthResponse;
let tokenA: string;
let tokenB: string;
let service: { a: string; b: string };
const appointmentsA: string[] = [];
let appointmentB: string;
const tag = Date.now().toString(36);
const DAY = '2026-11-10';
const slot = (hour: number) => `${DAY}T${String(hour).padStart(2, '0')}:00:00-03:00`;
const PET_NAMES = ['Thor', 'Mel', 'Paçoca', 'Luna', 'Frederico Augusto', 'Bento', 'Rex', 'Nina'];

async function driverToken(as: AuthResponse, slug: string, phone: string): Promise<string> {
  await ctx.http().patch('/v1/account/booking').set(...bearer(as)).send({ slug, bookingEnabled: true }).expect(200);
  const inv = (await ctx.http().post('/v1/account/drivers').set(...bearer(as)).send({ name: 'Jorge', phone }).expect(201))
    .body as DriverInvite;
  const session = (await ctx.http().post(`/v1/public/shops/${slug}/driver/verify`).send({ phone, code: inv.code }).expect(200))
    .body as DriverSession;
  return session.token;
}

const createService = async (as: AuthResponse): Promise<string> =>
  (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(as))
      .send({ name: 'Creche', category: 'servico', price: 5000, cost: 1000, stock: null, durationMinutes: 60 })
      .expect(201)
  ).body.id;

async function book(as: AuthResponse, serviceId: string, name: string, hour: number): Promise<string> {
  const c = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(as))
      .send({ name: `Tutor ${name}`, pickupAddress: `Rua ${name}, ${hour}`, pets: [{ name, species: 'cao' }] })
      .expect(201)
  ).body;
  return (
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(as))
      .send({ clientId: c.id, petId: c.pets[0].id, serviceId, startsAt: slot(hour), withTransport: true })
      .expect(201)
  ).body.id;
}

const setStatus = (as: AuthResponse, id: string, status: string) =>
  ctx.http().post(`/v1/appointments/${id}/status`).set(...bearer(as)).send({ status }).expect(201);
const route = async (t = tokenA): Promise<DriverRouteToday> =>
  (await ctx.http().get('/v1/driver/route/today').set('Authorization', `Bearer ${t}`).expect(200)).body;
const car = async (appointmentId: string): Promise<CarStatus> =>
  (await ctx.http().get(`/v1/appointments/${appointmentId}/car`).set(...bearer(shopA)).expect(200)).body;
const mark = (id: string, body: object, t = tokenA) =>
  ctx.http().patch(`/v1/driver/stops/${id}`).set('Authorization', `Bearer ${t}`).send(body);

beforeAll(async () => {
  ctx = await createTestApp();
  shopA = await signup(ctx);
  shopB = await signup(ctx);
  tokenA = await driverToken(shopA, `crit-a-${tag}`, '11987660001');
  tokenB = await driverToken(shopB, `crit-b-${tag}`, '11987660002');
  service = { a: await createService(shopA), b: await createService(shopB) };
  // Loja A: 8 atendimentos com transporte; o 7º é cancelado e o 8º faltou. Sobram 6.
  for (const [i, name] of PET_NAMES.entries()) appointmentsA.push(await book(shopA, service.a, name, 8 + i));
  await setStatus(shopA, appointmentsA[6]!, 'cancelado');
  await setStatus(shopA, appointmentsA[7]!, 'faltou');
  appointmentB = await book(shopB, service.b, 'Doutor', 9);
});
afterAll(async () => ctx.app.close());

describe('motorista: critérios do PET-279', () => {
  it('o padrão da loja nova trava a ordem e a rota traz 6 paradas com pet e endereço, sem cancelado nem faltou', async () => {
    const r = await route();
    expect(r.goEarly).toBe(false);
    expect(r.ida.stops.map((s) => s.petName)).toEqual(PET_NAMES.slice(0, 6));
    expect(r.ida.stops.every((s) => s.address?.startsWith('Rua '))).toBe(true);
    expect(r.volta.stops).toHaveLength(6);
  });

  it('código errado ou vencido responde 401 sem dado de rota; sem token também', async () => {
    const res = await ctx
      .http()
      .post(`/v1/public/shops/crit-a-${tag}/driver/verify`)
      .send({ phone: '11987660001', code: '000000' })
      .expect(401);
    expect(res.body).toEqual(expect.not.objectContaining({ ida: expect.anything() }));
    expect(res.body.code).toBe('INVALID_CODE');
    await ctx.http().get('/v1/driver/route/today').expect(401);
    await ctx.http().get('/v1/driver/route/today').set('Authorization', 'Bearer 000000').expect(401);
  });

  it('o código da loja A não mostra a loja B e o atendimento da B não abre', async () => {
    const r = await route();
    const all = JSON.stringify(r);
    expect(all).not.toContain('Doutor');
    const b = await route(tokenB);
    expect(b.ida.stops.map((s) => s.petName)).toEqual(['Doutor']);
    await ctx.http().get(`/v1/appointments/${appointmentB}`).set('Authorization', `Bearer ${tokenA}`).expect(403);
    const stopB = b.ida.stops[0]!;
    await mark(stopB.id, { status: 'peguei' }, tokenA).expect(404);
  });

  it('ao pular a 3ª pelo modal, ela fica pulada, a 4ª é a vez e 5 e 6 seguem travadas (409)', async () => {
    const ida = (await route()).ida.stops;
    await mark(ida[3]!.id, { status: 'peguei' }).expect(409); // ainda não é a vez
    await mark(ida[0]!.id, { status: 'peguei' }).expect(200);
    await mark(ida[1]!.id, { status: 'peguei' }).expect(200);
    await mark(ida[2]!.id, { status: 'pulada' }).expect(400); // sem motivo
    await mark(ida[2]!.id, { status: 'pulada', reason: 'Ninguém atendeu' }).expect(200);
    const after = (await route()).ida.stops;
    expect(after.map((s) => s.status)).toEqual(['peguei', 'peguei', 'pulada', 'pendente', 'pendente', 'pendente']);
    // A marcação do motorista é a fonte do estado do carro que o tutor e a agenda leem.
    expect((await car(appointmentsA[0]!)).carState).toBe('pegou');
    expect((await car(appointmentsA[1]!)).carState).toBe('pegou');
    expect((await car(appointmentsA[2]!)).carState).toBe('aguardando'); // pulada: o carro não pegou
    expect((await car(appointmentsA[3]!)).carState).toBe('aguardando');
    await mark(ida[4]!.id, { status: 'peguei' }).expect(409);
    await mark(ida[5]!.id, { status: 'peguei' }).expect(409);
    await mark(ida[3]!.id, { status: 'peguei' }).expect(200);
  });

  it('entregar todos na volta termina a rota e o status dos atendimentos não muda', async () => {
    const before = await Promise.all(
      appointmentsA.slice(0, 6).map(async (id) => (await ctx.http().get(`/v1/appointments/${id}`).set(...bearer(shopA)).expect(200)).body.status),
    );
    const volta = (await route()).volta.stops;
    for (const s of volta) await mark(s.id, { status: 'entreguei' }).expect(200);
    const last = (await route()).volta.stops;
    expect(last.every((s) => s.status === 'entreguei')).toBe(true);
    const afterStatus = await Promise.all(
      appointmentsA.slice(0, 6).map(async (id) => (await ctx.http().get(`/v1/appointments/${id}`).set(...bearer(shopA)).expect(200)).body.status),
    );
    expect(afterStatus).toEqual(before);
    expect((await car(appointmentsA[0]!)).carState).toBe('entregou');
    expect((await car(appointmentsA[2]!)).carState).toBe('entregou');
    expect((await car(appointmentsA[0]!)).carDroppedAt).not.toBeNull();
  });

  it('a sessão do motorista vale só até o fim do dia da rota: no dia seguinte, 401', async () => {
    await ctx.http().get('/v1/driver/route/today').set('Authorization', `Bearer ${tokenA}`).expect(200);
    ctx.clock.set('2026-11-11T15:00:00Z');
    try {
      await ctx.http().get('/v1/driver/route/today').set('Authorization', `Bearer ${tokenA}`).expect(401);
      await mark(appointmentsA[0]!, { status: 'peguei' }).expect(401);
    } finally {
      ctx.clock.set('2026-11-10T15:00:00Z');
    }
  });

  it('código gerado num dia não abre a sessão no dia seguinte', async () => {
    const inv = (
      await ctx
        .http()
        .post('/v1/account/drivers')
        .set(...bearer(shopA))
        .send({ name: 'Outro', phone: '11987660077' })
        .expect(201)
    ).body as DriverInvite;
    ctx.clock.set('2026-11-11T02:59:00Z'); // ainda 10/11 às 23h59 em São Paulo, mas o código já venceu (10 min)
    try {
      await ctx
        .http()
        .post(`/v1/public/shops/crit-a-${tag}/driver/verify`)
        .send({ phone: '11987660077', code: inv.code })
        .expect(401);
    } finally {
      ctx.clock.set('2026-11-10T15:00:00Z');
    }
  });

  it('só o hash do código fica salvo', async () => {
    const rows = await ctx.prisma.driverLoginCode.findMany({ select: { codeHash: true } });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.codeHash))).toBe(true);
  });
});

import type {
  AuthResponse,
  DriverInvite,
  DriverRouteToday,
  DriverSession,
  TransportRoute,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

/** PET-196: o motorista marca a ida e a volta no celular; a equipe só vê a ordem. */
let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let manager: AuthResponse;
let stranger: AuthResponse;
let token: string;
let strangerToken: string;
let service: string;
const tag = Date.now().toString(36);
const DAY = '2026-11-10'; // dia local do relógio de teste (12h em São Paulo)
const slot = (hour: number) => `${DAY}T${String(hour).padStart(2, '0')}:00:00-03:00`;
const at = (hhmm: string) => `${DAY}T${String(Number(hhmm.slice(0, 2)) + 3).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`;

async function invite(role: 'gerente' | 'atendente'): Promise<AuthResponse> {
  const link = (
    await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role }).expect(201)
  ).body as { token: string };
  return (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: link.token, name: role, email: uniqueEmail(role), password: PASSWORD }) // scan-allow: fake
      .expect(201)
  ).body as AuthResponse;
}

async function driverToken(as: AuthResponse, slug: string, phone: string): Promise<string> {
  await ctx.http().patch('/v1/account/booking').set(...bearer(as)).send({ slug, bookingEnabled: true }).expect(200);
  const inv = (
    await ctx.http().post('/v1/account/drivers').set(...bearer(as)).send({ name: 'Carlos', phone }).expect(201)
  ).body as DriverInvite;
  const session = (
    await ctx.http().post(`/v1/public/shops/${slug}/driver/verify`).send({ phone, code: inv.code }).expect(200)
  ).body as DriverSession;
  return session.token;
}

async function makeClient(name: string, pet: string, tutorAddr: string, petAddr = '') {
  const res = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name, pickupAddress: tutorAddr, pets: [{ name: pet, species: 'cao', pickupAddress: petAddr }] })
    .expect(201);
  return { clientId: res.body.id as string, petId: res.body.pets[0].id as string };
}

const book = (c: { clientId: string; petId: string }, hour: number) =>
  ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(owner))
    .send({ ...c, serviceId: service, startsAt: slot(hour), withTransport: true })
    .expect(201);

const today = async (): Promise<DriverRouteToday> =>
  (await ctx.http().get('/v1/driver/route/today').set('Authorization', `Bearer ${token}`).expect(200))
    .body as DriverRouteToday;
const mark = (id: string, body: object, t = token) =>
  ctx.http().patch(`/v1/driver/stops/${id}`).set('Authorization', `Bearer ${t}`).send(body);
const setSettings = (body: object) =>
  ctx.http().patch('/v1/transport/settings').set(...bearer(owner)).send(body).expect(200);

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  stranger = await signup(ctx);
  attendant = await invite('atendente');
  manager = await invite('gerente');
  token = await driverToken(owner, `rota-${tag}`, '11987650001');
  strangerToken = await driverToken(stranger, `rota2-${tag}`, '11987650002');
  service = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name: 'Creche', category: 'servico', price: 5000, cost: 1000, stock: null, durationMinutes: 60 })
      .expect(201)
  ).body.id;
  for (const [i, [n, p, a, pa]] of [
    ['Ana', 'Thor', 'Rua A, 1', ''],
    ['Bruno', 'Rex', 'Rua B, 2', ''],
    ['Carla', 'Mel', 'Rua da Carla, 3', 'Rua do Pet, 30'],
    ['Diego', 'Bolt', 'Rua D, 4', ''],
  ].entries()) {
    await book(await makeClient(n!, p!, a!, pa), 12 + i);
  }
  await setSettings({ minutesPerStop: 15 });
});
afterAll(async () => ctx.app.close());

describe('motorista no celular (PET-196)', () => {
  it('a rota de hoje traz ida e volta, com endereço do pet sobre o do tutor', async () => {
    const r = await today();
    expect(r.ida.stops.map((s) => s.clientName)).toEqual(['Ana', 'Bruno', 'Carla', 'Diego']);
    expect(r.volta.stops).toHaveLength(4);
    expect(r.goEarly).toBe(false); // a ordem é sempre da creche
    expect(r.ida.stops.map((s) => s.address)).toEqual(['Rua A, 1', 'Rua B, 2', 'Rua do Pet, 30', 'Rua D, 4']);
    expect(r.ida.stops.map((s) => s.estimatedAt)).toEqual([at('07:00'), at('07:15'), at('07:30'), at('07:45')]);
  });

  it('só o motorista marca: equipe e quem não tem token recebem erro; outra loja não acha a parada', async () => {
    const r = await today();
    const id = r.ida.stops[0]!.id;
    for (const who of [owner, manager, attendant]) {
      await ctx.http().patch(`/v1/transport/stops/${id}`).set(...bearer(who)).send({ status: 'peguei' }).expect(404);
      await ctx.http().patch(`/v1/driver/stops/${id}`).set(...bearer(who)).send({ status: 'peguei' }).expect(401);
    }
    await ctx.http().patch(`/v1/driver/stops/${id}`).send({ status: 'peguei' }).expect(401);
    await mark(id, { status: 'peguei' }, strangerToken).expect(404);
    // Equipe vê a ordem.
    for (const who of [owner, manager, attendant]) {
      const res = await ctx.http().get(`/v1/transport/routes?day=${DAY}&leg=ida`).set(...bearer(who)).expect(200);
      expect((res.body as TransportRoute).stops).toHaveLength(4);
    }
    expect((await today()).ida.stops[0]!.status).toBe('pendente');
  });

  it('"Saí da creche" grava a hora, não bloqueia Peguei e não muda a previsão', async () => {
    const before = await today();
    ctx.clock.set(at('06:55'));
    const res = await ctx
      .http()
      .post('/v1/driver/departure')
      .set('Authorization', `Bearer ${token}`)
      .send({ leg: 'ida' })
      .expect(200);
    const route = res.body as TransportRoute;
    expect(route.departedAt).toBe(at('06:55'));
    expect(route.stops.map((s) => s.estimatedAt)).toEqual(before.ida.stops.map((s) => s.estimatedAt));
    // Repetir não muda a hora gravada.
    ctx.clock.set(at('06:58'));
    const again = await ctx
      .http()
      .post('/v1/driver/departure')
      .set('Authorization', `Bearer ${token}`)
      .send({ leg: 'ida' })
      .expect(200);
    expect((again.body as TransportRoute).departedAt).toBe(at('06:55'));
    await ctx.http().post('/v1/driver/departure').send({ leg: 'ida' }).expect(401);
  });

  it('peguei grava a hora real e a previsão segue a última concluída (Bruno 7h22 → Carla 7h37, Diego 7h52)', async () => {
    const r = await today();
    ctx.clock.set(at('07:02'));
    await mark(r.ida.stops[0]!.id, { status: 'peguei' }).expect(200);
    ctx.clock.set(at('07:22'));
    const res = await mark(r.ida.stops[1]!.id, { status: 'peguei' }).expect(200);
    const stops = (res.body as TransportRoute).stops;
    expect(stops[1]!.status).toBe('peguei');
    expect(stops[1]!.actualAt).toBe(at('07:22'));
    expect(stops[2]!.estimatedAt).toBe(at('07:37'));
    expect(stops[3]!.estimatedAt).toBe(at('07:52'));
  });

  it('marcar de novo dá 409 e não muda a hora real', async () => {
    const r = await today();
    ctx.clock.set(at('07:30'));
    await mark(r.ida.stops[1]!.id, { status: 'peguei' }).expect(409);
    expect((await today()).ida.stops[1]!.actualAt).toBe(at('07:22'));
  });

  it('na ida só vale peguei ou pulada; na volta, entreguei ou pulada', async () => {
    const r = await today();
    await mark(r.ida.stops[2]!.id, { status: 'entreguei' }).expect(400);
    await mark(r.volta.stops[0]!.id, { status: 'peguei' }).expect(400);
  });

  it('pular sem motivo não grava; com motivo grava pulada, sem hora real e sem âncora', async () => {
    const r = await today();
    const carla = r.ida.stops[2]!;
    await mark(carla.id, { status: 'pulada' }).expect(400);
    await mark(carla.id, { status: 'pulada', reason: '   ' }).expect(400);
    expect((await today()).ida.stops[2]!.status).toBe('pendente');
    ctx.clock.set(at('07:40'));
    const res = await mark(carla.id, { status: 'pulada', reason: 'Tutor avisou que não vai hoje' }).expect(200);
    const stops = (res.body as TransportRoute).stops;
    expect(stops[2]).toMatchObject({
      status: 'pulada',
      actualAt: null,
      estimatedAt: null,
      skipReason: 'Tutor avisou que não vai hoje',
    });
    // A âncora continua sendo Bruno (7h22): Diego é a posição 4, duas à frente.
    expect(stops[3]!.estimatedAt).toBe(at('07:52'));
  });

  it('a ordem é sempre travada, mesmo em loja antiga com "Ir antes" ligado no banco', async () => {
    await ctx
      .http()
      .patch('/v1/transport/settings')
      .set(...bearer(attendant))
      .send({ minutesPerStop: 15 })
      .expect(403);
    const shopId = (await ctx.prisma.driver.findFirstOrThrow({ where: { phone: '11987650001' } })).shopId;
    await ctx.prisma.shop.update({ where: { id: shopId }, data: { transportGoEarly: true } });
    // Nem o PATCH das configurações consegue destravar.
    await ctx.http().patch('/v1/transport/settings').set(...bearer(manager)).send({ goEarly: true }).expect(200);
    const r = await today();
    expect(r.goEarly).toBe(false);
    const volta = r.volta.stops;
    await mark(volta[2]!.id, { status: 'entreguei' }).expect(409);
    ctx.clock.set(at('15:10'));
    await mark(volta[0]!.id, { status: 'entreguei' }).expect(200);
    await mark(volta[1]!.id, { status: 'entreguei' }).expect(200);
    await mark(volta[3]!.id, { status: 'entreguei' }).expect(409);
    await mark(volta[2]!.id, { status: 'entreguei' }).expect(200);
    const last = await today();
    expect(last.volta.stops.map((s) => s.status)).toEqual(['entreguei', 'entreguei', 'entreguei', 'pendente']);
  });
});

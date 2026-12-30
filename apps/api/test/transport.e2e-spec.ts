import type { AuthResponse, TransportRoute } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let manager: AuthResponse;
let service: string;
const DAY = '2026-11-11';

async function invite(role: 'gerente' | 'atendente', name: string): Promise<AuthResponse> {
  const token = (
    await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role }).expect(201)
  ).body.token as string;
  return (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token, name, email: uniqueEmail(role), password: PASSWORD }) // scan-allow: fake
      .expect(201)
  ).body as AuthResponse;
}

const slot = (hour: number) => `2026-11-11T${String(hour).padStart(2, '0')}:00:00-03:00`;

async function makeClient(
  name: string,
  petName: string,
  opts: { pickupAddress?: string; petPickupAddress?: string } = {},
): Promise<{ clientId: string; petId: string }> {
  const res = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({
      name,
      pickupAddress: opts.pickupAddress ?? '',
      pets: [{ name: petName, species: 'cao', pickupAddress: opts.petPickupAddress ?? '' }],
    })
    .expect(201);
  return { clientId: res.body.id, petId: res.body.pets[0].id };
}

async function book(clientId: string, petId: string, hour: number, withTransport: boolean) {
  return ctx
    .http()
    .post('/v1/appointments')
    .set(...bearer(owner))
    .send({ clientId, petId, serviceId: service, startsAt: slot(hour), withTransport })
    .expect(201);
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  attendant = await invite('atendente', 'Atendente');
  manager = await invite('gerente', 'Gerente');
  service = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name: 'Creche', category: 'servico', price: 5000, cost: 1000, stock: null, durationMinutes: 60 })
      .expect(201)
  ).body.id;
  const ana = await makeClient('Ana', 'Thor', { pickupAddress: 'Rua A, 100' });
  const bruno = await makeClient('Bruno', 'Rex', { pickupAddress: 'Rua B, 200' });
  const carla = await makeClient('Carla', 'Mel', {
    pickupAddress: 'Rua da Carla, 9',
    petPickupAddress: 'Rua do Pet, 300',
  });
  const diego = await makeClient('Diego', 'Bolt', { pickupAddress: 'Rua D, 400' });
  await book(ana.clientId, ana.petId, 12, true);
  await book(bruno.clientId, bruno.petId, 13, true);
  await book(carla.clientId, carla.petId, 14, true);
  await book(diego.clientId, diego.petId, 15, false);
});
afterAll(async () => ctx.app.close());

describe('transporte (PET-191)', () => {
  it('configuração padrão: ida 7h-8h, volta 15h-17h, 8 min por parada, aviso com 2 e atraso de 15', async () => {
    const res = await ctx.http().get('/v1/transport/settings').set(...bearer(owner)).expect(200);
    expect(res.body).toMatchObject({
      pickupStart: '07:00',
      pickupEnd: '08:00',
      returnStart: '15:00',
      returnEnd: '17:00',
      minutesPerStop: 8,
      warnStops: 2,
      lateMinutes: 15,
      orderRoles: ['dono', 'gerente', 'motorista'],
      emailWithoutPush: true,
    });
  });

  it('só dono e gerente editam a configuração: atendente recebe 403', async () => {
    await ctx
      .http()
      .patch('/v1/transport/settings')
      .set(...bearer(attendant))
      .send({ minutesPerStop: 20 })
      .expect(403);
    const res = await ctx
      .http()
      .patch('/v1/transport/settings')
      .set(...bearer(manager))
      .send({ minutesPerStop: 20 })
      .expect(200);
    expect(res.body.minutesPerStop).toBe(20);
    // Volta ao padrão para os outros testes.
    await ctx
      .http()
      .patch('/v1/transport/settings')
      .set(...bearer(owner))
      .send({ minutesPerStop: 8 })
      .expect(200);
  });

  it('só atendimentos com transporte viram parada, uma na ida e uma na volta', async () => {
    const ida = await ctx
      .http()
      .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
      .set(...bearer(owner))
      .expect(200);
    const route = ida.body as TransportRoute;
    expect(route.stops).toHaveLength(3);
    expect(route.stops.map((s) => s.clientName)).toEqual(['Ana', 'Bruno', 'Carla']);
    expect(route.stops[0]?.estimatedAt).toBe('2026-11-11T10:00:00.000Z');
    expect(route.stops[1]?.estimatedAt).toBe('2026-11-11T10:08:00.000Z');
    expect(route.stops[2]?.estimatedAt).toBe('2026-11-11T10:16:00.000Z');

    const volta = await ctx
      .http()
      .get(`/v1/transport/routes?day=${DAY}&leg=volta`)
      .set(...bearer(owner))
      .expect(200);
    expect((volta.body as TransportRoute).stops).toHaveLength(3);
  });

  it('pet com endereço próprio usa o endereço do pet; sem endereço no pet, usa o do tutor', async () => {
    const res = await ctx
      .http()
      .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
      .set(...bearer(owner))
      .expect(200);
    const stops = (res.body as TransportRoute).stops;
    expect(stops[0]?.address).toBe('Rua A, 100');
    expect(stops[2]?.address).toBe('Rua do Pet, 300');
  });

  it('parada traz a espécie do pet e a ordem inicial é a sugerida', async () => {
    const res = await ctx
      .http()
      .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
      .set(...bearer(owner))
      .expect(200);
    const route = res.body as TransportRoute;
    expect(route.suggested).toBe(true);
    expect(route.stops.map((s) => s.species)).toEqual(['cao', 'cao', 'cao']);
  });

  it('arrastar a ordem tira a etiqueta de ordem sugerida', async () => {
    const route = (
      await ctx
        .http()
        .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
        .set(...bearer(owner))
        .expect(200)
    ).body as TransportRoute;
    const moved = [route.stops[1]!, route.stops[0]!, ...route.stops.slice(2)].map((s) => s.id);
    const res = await ctx
      .http()
      .post('/v1/transport/routes/reorder')
      .set(...bearer(owner))
      .send({ day: DAY, leg: 'ida', stopIds: moved })
      .expect(201);
    expect((res.body as TransportRoute).suggested).toBe(false);
    expect((res.body as TransportRoute).stops.map((s) => s.id)).toEqual(moved);
    // Volta à ordem sugerida para os testes seguintes.
    await ctx
      .http()
      .post('/v1/transport/routes/reorder')
      .set(...bearer(owner))
      .send({ day: DAY, leg: 'ida', stopIds: route.stops.map((s) => s.id) })
      .expect(201);
  });

  it('pet e tutor sem endereço: a parada fica sem endereço e continua na rota', async () => {
    const sem = await makeClient('Gabi', 'Nina', {});
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({ clientId: sem.clientId, petId: sem.petId, serviceId: service, startsAt: slot(18), withTransport: true })
      .expect(201);
    const res = await ctx
      .http()
      .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
      .set(...bearer(owner))
      .expect(200);
    const stop = (res.body as TransportRoute).stops.find((s) => s.clientName === 'Gabi');
    expect(stop?.address).toBe('');
  });

  it('qualquer usuário logado marca peguei, entreguei ou pulada e grava a hora real', async () => {
    const route = (
      await ctx
        .http()
        .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
        .set(...bearer(owner))
        .expect(200)
    ).body as TransportRoute;
    const first = route.stops[0]!;
    const marked = await ctx
      .http()
      .patch(`/v1/transport/stops/${first.id}`)
      .set(...bearer(attendant))
      .send({ status: 'peguei' })
      .expect(200);
    const after = (marked.body as TransportRoute).stops.find((s) => s.id === first.id)!;
    expect(after.status).toBe('peguei');
    expect(after.actualAt).toBe('2026-11-10T15:00:00.000Z');

    const skipped = await ctx
      .http()
      .patch(`/v1/transport/stops/${route.stops[1]!.id}`)
      .set(...bearer(attendant))
      .send({ status: 'pulada' })
      .expect(200);
    const skippedStop = (skipped.body as TransportRoute).stops.find(
      (s) => s.id === route.stops[1]!.id,
    )!;
    expect(skippedStop.status).toBe('pulada');
    expect(skippedStop.actualAt).toBeNull();
    expect(skippedStop.estimatedAt).toBeNull();
  });

  it('reordena a rota e a previsão segue a nova ordem', async () => {
    const route = (
      await ctx
        .http()
        .get(`/v1/transport/routes?day=${DAY}&leg=volta`)
        .set(...bearer(owner))
        .expect(200)
    ).body as TransportRoute;
    const reversed = [...route.stops].reverse().map((s) => s.id);
    const res = await ctx
      .http()
      .post('/v1/transport/routes/reorder')
      .set(...bearer(attendant))
      .send({ day: DAY, leg: 'volta', stopIds: reversed })
      .expect(201);
    expect((res.body as TransportRoute).stops.map((s) => s.id)).toEqual(reversed);
  });

  it('marcar de novo dá 409 e não muda a hora real', async () => {
    const route = (
      await ctx
        .http()
        .get(`/v1/transport/routes?day=${DAY}&leg=volta`)
        .set(...bearer(owner))
        .expect(200)
    ).body as TransportRoute;
    const first = route.stops[0]!;
    const marked = await ctx
      .http()
      .patch(`/v1/transport/stops/${first.id}`)
      .set(...bearer(attendant))
      .send({ status: 'entreguei' })
      .expect(200);
    const after = (marked.body as TransportRoute).stops.find((s) => s.id === first.id)!;
    expect(after.actualAt).toBe('2026-11-10T15:00:00.000Z');
    await ctx
      .http()
      .patch(`/v1/transport/stops/${first.id}`)
      .set(...bearer(attendant))
      .send({ status: 'entreguei' })
      .expect(409);
    const again = (
      await ctx
        .http()
        .get(`/v1/transport/routes?day=${DAY}&leg=volta`)
        .set(...bearer(owner))
        .expect(200)
    ).body as TransportRoute;
    expect(again.stops.find((s) => s.id === first.id)?.actualAt).toBe('2026-11-10T15:00:00.000Z');
  });

  it('configuração inválida devolve 422 e não grava nada', async () => {
    await ctx
      .http()
      .patch('/v1/transport/settings')
      .set(...bearer(owner))
      .send({ pickupEnd: '07:00' })
      .expect(422);
    await ctx
      .http()
      .patch('/v1/transport/settings')
      .set(...bearer(owner))
      .send({ minutesPerStop: 0 })
      .expect(422);
    const res = await ctx.http().get('/v1/transport/settings').set(...bearer(owner)).expect(200);
    expect(res.body.pickupEnd).toBe('08:00');
    expect(res.body.minutesPerStop).toBe(8);
  });

  it('dois primeiros acessos simultâneos à rota não dão 500', async () => {
    const novo = await makeClient('Eva', 'Pipoca', { pickupAddress: 'Rua E, 500' });
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({
        clientId: novo.clientId,
        petId: novo.petId,
        serviceId: service,
        startsAt: '2026-11-12T12:00:00-03:00',
        withTransport: true,
      })
      .expect(201);
    const [a, b] = await Promise.all([
      ctx.http().get(`/v1/transport/routes?day=2026-11-12&leg=ida`).set(...bearer(owner)),
      ctx.http().get(`/v1/transport/routes?day=2026-11-12&leg=ida`).set(...bearer(owner)),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect((a.body as TransportRoute).stops).toHaveLength(1);
    expect((b.body as TransportRoute).stops).toHaveLength(1);
  });

  it('atendimento novo com transporte entra na rota já gerada', async () => {
    const novo = await makeClient('Fabio', 'Bolt', { pickupAddress: 'Rua F, 600' });
    await book(novo.clientId, novo.petId, 17, true);
    const res = await ctx
      .http()
      .get(`/v1/transport/routes?day=${DAY}&leg=ida`)
      .set(...bearer(owner))
      .expect(200);
    const stops = (res.body as TransportRoute).stops;
    expect(stops).toHaveLength(4);
    expect(stops.at(-1)?.clientName).toBe('Fabio');
  });
});

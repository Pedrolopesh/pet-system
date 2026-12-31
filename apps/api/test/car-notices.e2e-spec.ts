import type { AuthResponse, CarStatus, TutorSession } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { NotificationPushService } from '../src/modules/notifications/push.service.js';
import { bearer, createTestApp, type Ctx, signup, uniqueEmail } from './helpers.js';

/** PET-197: estado do carro, previsão e avisos ao tutor (push, e-mail e atraso). */
let ctx: Ctx;
let owner: AuthResponse;
let other: AuthResponse;
let service: string;
const tag = Date.now().toString(36);
const DAY = '2026-11-10'; // dia local do relógio de teste
const T = (token: string) => ({ Authorization: `Bearer ${token}` });
const at = (hhmm: string) => `${DAY}T${String(Number(hhmm.slice(0, 2)) + 3).padStart(2, '0')}:${hhmm.slice(3)}:00.000Z`;

type Stop = { clientId: string; petId: string; appt: string; email: string; token: string };
const stops: Stop[] = [];

async function tutor(slug: string): Promise<{ token: string; email: string }> {
  const email = uniqueEmail('tutor');
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  let s = (await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)).body as TutorSession;
  s = (
    await ctx
      .http()
      .post('/v1/tutor/profile')
      .set(T(s.token))
      .send({ name: 'Marina Souza', phone: '(48) 99999-1111', pet: { name: 'Thor', species: 'cao' } }) // scan-allow: telefone falso
      .expect(200)
  ).body as TutorSession;
  return { token: s.token, email };
}

const car = (as: AuthResponse, id: string, state: string) =>
  ctx.http().patch(`/v1/appointments/${id}/car`).set(...bearer(as)).send({ state });
const sentTo = (email: string) => ctx.mailer.sent.filter((m) => m.to === email);
const notices = (clientId: string, kind?: string) =>
  ctx.prisma.transportNotice.findMany({ where: { clientId, ...(kind ? { kind: kind as 'atraso' } : {}) } });

async function shop(as: AuthResponse, slug: string) {
  await ctx.http().patch('/v1/account/booking').set(...bearer(as)).send({ slug, bookingEnabled: true }).expect(200);
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  other = await signup(ctx);
  await shop(owner, `carro-${tag}`);
  await shop(other, `carro2-${tag}`);
  service = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name: 'Creche', category: 'servico', price: 5000, cost: 1000, stock: null, durationMinutes: 60 })
      .expect(201)
  ).body.id;
  // Seis paradas, uma por hora (12h às 17h), cada uma com tutor logado no portal.
  for (let i = 0; i < 6; i++) {
    const t = await tutor(`carro-${tag}`);
    const client = await ctx.prisma.client.findFirstOrThrow({
      where: { email: t.email, shop: { slug: `carro-${tag}` } },
      include: { pets: true },
    });
    const appt = (
      await ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId: client.id,
          petId: client.pets[0]!.id,
          serviceId: service,
          startsAt: `${DAY}T${String(12 + i).padStart(2, '0')}:00:00-03:00`,
          withTransport: true,
        })
        .expect(201)
    ).body.id as string;
    stops.push({ clientId: client.id, petId: client.pets[0]!.id, appt, email: t.email, token: t.token });
  }
});
afterAll(async () => ctx.app.close());

describe('estado do carro e avisos (PET-197)', () => {
  it('a previsão de busca e de entrega nasce de startsAt e endsAt e a agenda ajusta', async () => {
    const s = (await ctx.http().get(`/v1/appointments/${stops[0]!.appt}/car`).set(...bearer(owner)).expect(200)).body as CarStatus;
    expect(s.carState).toBe('aguardando');
    expect(s.pickupForecastAt).toBe(at('12:00'));
    expect(s.dropoffForecastAt).toBe(at('13:00'));
    const adj = await ctx
      .http()
      .patch(`/v1/appointments/${stops[5]!.appt}/car-forecast`)
      .set(...bearer(owner))
      .send({ pickupForecastAt: at('16:30') })
      .expect(200);
    expect((adj.body as CarStatus).pickupForecastAt).toBe(at('16:30'));
    await ctx.http().patch(`/v1/appointments/${stops[5]!.appt}/car-forecast`).set(...bearer(owner)).send({}).expect(400);
    await ctx.prisma.appointment.update({ where: { id: stops[5]!.appt }, data: { pickupForecastAt: null } });
  });

  it('o estado do carro é separado do status do atendimento e só anda para frente', async () => {
    ctx.clock.set(at('11:55'));
    await car(owner, stops[0]!.appt, 'saiu').expect(200);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id: stops[0]!.appt } });
    expect(row.carState).toBe('saiu');
    expect(row.status).toBe('agendado');
    await car(owner, stops[0]!.appt, 'saiu').expect(409);
    await car(owner, stops[0]!.appt, 'bagunca').expect(400);
  });

  it('tutor na 3ª parada de 6: ao restar 2 antes dele sai 1 aviso só, sem repetir a cada coleta', async () => {
    // 'saiu' da primeira parada já deixou 2 antes da 3ª: um e-mail "Faltam 2" (sem push ativo).
    const third = stops[2]!;
    const faltam = () => sentTo(third.email).filter((m) => m.subject.startsWith('Faltam 2'));
    expect(faltam()).toHaveLength(1);
    ctx.clock.set(at('12:00'));
    await car(owner, stops[0]!.appt, 'pegou').expect(200);
    ctx.clock.set(at('13:00'));
    await car(owner, stops[1]!.appt, 'pegou').expect(200);
    expect(faltam()).toHaveLength(1);
    expect(await notices(third.clientId, 'faltam_paradas')).toHaveLength(1);
    // Cada tutor recebe no máximo um "faltam".
    for (const s of stops) expect((await notices(s.clientId, 'faltam_paradas')).length).toBeLessThanOrEqual(1);
    // Os que estão na frente não receberam esse aviso.
    expect(await notices(stops[0]!.clientId, 'faltam_paradas')).toHaveLength(0);
  });

  it('o aviso de carro saiu vai para o tutor do atendimento', async () => {
    await car(owner, stops[3]!.appt, 'saiu').expect(200);
    expect(sentTo(stops[3]!.email).some((m) => m.subject === 'O carro saiu')).toBe(true);
    expect(sentTo(stops[4]!.email).some((m) => m.subject === 'O carro saiu')).toBe(false);
  });

  it('busca prevista 7h30 e carro às 7h47 (17 min) avisa o atraso; 8 min não avisa', async () => {
    const late = stops[2]!;
    await ctx.prisma.appointment.update({ where: { id: late.appt }, data: { pickupForecastAt: new Date(at('07:30')) } });
    ctx.clock.set(at('07:47'));
    await car(owner, late.appt, 'pegou').expect(200);
    const atraso = await notices(late.clientId, 'atraso');
    expect(atraso).toHaveLength(1);
    expect(sentTo(late.email).some((m) => m.subject === 'O carro está atrasado' && m.text.includes('17 minutos'))).toBe(true);

    const punctual = stops[3]!;
    await ctx.prisma.appointment.update({ where: { id: punctual.appt }, data: { pickupForecastAt: new Date(at('07:30')) } });
    ctx.clock.set(at('07:38'));
    await car(owner, punctual.appt, 'pegou').expect(200);
    expect(await notices(punctual.clientId, 'atraso')).toHaveLength(0);
  });

  it('o atraso usa o limite da creche (editável)', async () => {
    await ctx.http().patch('/v1/transport/settings').set(...bearer(owner)).send({ lateMinutes: 5 }).expect(200);
    const s = stops[4]!;
    await ctx.prisma.appointment.update({ where: { id: s.appt }, data: { pickupForecastAt: new Date(at('07:30')) } });
    ctx.clock.set(at('07:38'));
    await car(owner, s.appt, 'pegou').expect(200);
    expect(await notices(s.clientId, 'atraso')).toHaveLength(1);
    await ctx.http().patch('/v1/transport/settings').set(...bearer(owner)).send({ lateMinutes: 15 }).expect(200);
  });

  it('o tutor vê estado, previsão e atraso do carro; só os pets dele', async () => {
    const mine = (await ctx.http().get('/v1/tutor/transport/car').set(T(stops[2]!.token)).expect(200)).body as CarStatus[];
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ appointmentId: stops[2]!.appt, carState: 'pegou' });
    expect(mine[0]!.pickupForecastAt).toBe(at('07:30'));
    // Pendente com a previsão estourada: o texto de atraso da tela 11.
    ctx.clock.set(at('12:40'));
    const waiting = (await ctx.http().get('/v1/tutor/transport/car').set(T(stops[5]!.token)).expect(200)).body as CarStatus[];
    expect(waiting[0]!.stopsBefore).toBeGreaterThanOrEqual(0);
    expect(waiting[0]!.lateMinutes).toBeNull();
    ctx.clock.set(at('17:20'));
    const overdue = (await ctx.http().get('/v1/tutor/transport/car').set(T(stops[5]!.token)).expect(200)).body as CarStatus[];
    expect(overdue[0]!.lateMinutes).toBe(20);
    await ctx.http().get('/v1/tutor/transport/car').expect(401);
  });

  it('evento de outra loja não aparece nem se marca: a loja B não vê o atendimento da loja A', async () => {
    await ctx.http().get(`/v1/appointments/${stops[1]!.appt}/car`).set(...bearer(other)).expect(404);
    await car(other, stops[1]!.appt, 'entregou').expect(404);
    await ctx.http().patch(`/v1/appointments/${stops[1]!.appt}/car-forecast`).set(...bearer(other)).send({ pickupForecastAt: at('09:00') }).expect(404);
    const slugB = `carro2-${tag}`;
    const b = await tutor(slugB);
    const mine = (await ctx.http().get('/v1/tutor/transport/car').set(T(b.token)).expect(200)).body as CarStatus[];
    expect(mine).toEqual([]);
  });

  it('atendimento cancelado ou sem transporte não tem carro', async () => {
    const s = stops[5]!;
    await ctx.http().post(`/v1/appointments/${s.appt}/status`).set(...bearer(owner)).send({ status: 'cancelado' }).expect(201);
    await car(owner, s.appt, 'saiu').expect(409);
  });

  it('com push ativo o aviso vai para todos os aparelhos e não vai por e-mail; sem aparelho cai para e-mail', async () => {
    const push = ctx.app.get(NotificationPushService);
    const enabled = vi.spyOn(push, 'enabled', 'get').mockReturnValue(true);
    const send = vi.spyOn(push, 'send').mockResolvedValue();
    const s = stops[4]!;
    for (const ep of ['https://push.example.com/celular', 'https://push.example.com/tablet']) {
      await ctx.prisma.pushSubscription.create({
        data: { shopId: owner.shop.id, clientId: s.clientId, endpoint: ep, p256dh: 'p', auth: 'a' }, // scan-allow: fake
      });
    }
    const before = sentTo(s.email).length;
    ctx.clock.set(at('13:00'));
    await car(owner, s.appt, 'entregou').expect(200);
    // Atraso da entrega (13h previstas 17h? não): o carro ficou adiantado, então nada vai.
    expect(send).not.toHaveBeenCalled();
    // Força um aviso: carro saiu para uma parada nova com os dois aparelhos.
    const t = stops[3]!;
    await ctx.prisma.pushSubscription.createMany({
      data: ['a', 'b'].map((x) => ({ shopId: owner.shop.id, clientId: t.clientId, endpoint: `https://push.example.com/${x}`, p256dh: 'p', auth: 'a' })), // scan-allow: fake
    });
    await ctx.prisma.appointment.update({ where: { id: t.appt }, data: { dropoffForecastAt: new Date(at('10:00')) } });
    const mails = sentTo(t.email).length;
    ctx.clock.set(at('13:30'));
    await car(owner, t.appt, 'entregou').expect(200);
    expect(send).toHaveBeenCalledTimes(2);
    expect(sentTo(t.email)).toHaveLength(mails);
    const row = await ctx.prisma.transportNotice.findFirstOrThrow({ where: { clientId: t.clientId, kind: 'atraso' } });
    expect(row).toMatchObject({ channel: 'push', devices: 2 });
    expect(sentTo(s.email)).toHaveLength(before);
    enabled.mockRestore();
    send.mockRestore();
  });

  it('sem chaves VAPID o push fica desligado: o stub não envia e o aviso vai por e-mail', async () => {
    const push = ctx.app.get(NotificationPushService);
    expect(push.enabled).toBe(false);
    const spy = vi.spyOn(push, 'send');
    const s = stops[1]!;
    await ctx.prisma.appointment.update({ where: { id: s.appt }, data: { dropoffForecastAt: new Date(at('09:00')) } });
    ctx.clock.set(at('13:30'));
    await car(owner, s.appt, 'entregou').expect(200);
    const notice = await ctx.prisma.transportNotice.findFirstOrThrow({ where: { clientId: s.clientId, kind: 'atraso' } });
    expect(notice.channel).toBe('email');
    expect(spy).not.toHaveBeenCalled();
  });
});

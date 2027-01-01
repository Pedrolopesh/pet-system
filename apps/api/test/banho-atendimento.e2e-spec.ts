import { randomBytes } from 'node:crypto';

import type { Appointment, AuthResponse, Client, TutorMe, TutorSession } from '@petsystem/contracts';
import { APPOINTMENT_PHOTO_URL_TTL_SECONDS } from '@petsystem/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DemoService } from '../src/modules/demo/demo.service.js';
import { bearer, createTestApp, type Ctx, NOW, signup, uniqueEmail } from './helpers.js';

// Banho ligado ao atendimento (PET-235): hora de início e de fim, foto do pet pronto e limpeza.

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;
let serviceId: string;

const MB = 1024 * 1024;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `banho-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  serviceId = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name: 'Banho', category: 'servico', price: 5000, cost: 1500, stock: null, durationMinutes: 60 })
      .expect(201)
  ).body.id;
});
beforeEach(() => {
  ctx.clock.set(NOW);
  ctx.petFiles.reset();
});
afterAll(async () => ctx.app.close());

const jpeg = (width = 1200, height = 900) =>
  sharp({ create: { width, height, channels: 3, background: '#2563eb' } }).jpeg().toBuffer();

/** JPEG de ~4 MB: ruído não comprime, então o tamanho fica perto do pedido. */
const bigJpeg = async (): Promise<Buffer> => {
  const size = 1700;
  const raw = Buffer.alloc(size * size * 3);
  randomBytes(raw.length).copy(raw);
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
};

async function tutorWithAppointment(start = '2026-11-11T09:00:00-03:00') {
  const email = uniqueEmail('tutor');
  const client = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name: 'Rita Tutora', email, pets: [{ name: 'Bidu', species: 'cao' }] })
      .expect(201)
  ).body as Client;
  const appointment = (
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({ clientId: client.id, petId: client.pets[0]!.id, serviceId, startsAt: start })
      .expect(201)
  ).body as Appointment;
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const session = (
    await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  return { client, appointment, token: session.token };
}

const status = (id: string, to: string) =>
  ctx
    .http()
    .post(`/v1/appointments/${id}/status`)
    .set(...bearer(owner))
    .send({ status: to });

const photo = (id: string, body: Buffer, type = 'image/jpeg') =>
  ctx
    .http()
    .post(`/v1/appointments/${id}/photo`)
    .set(...bearer(owner))
    .attach('file', body, { filename: 'foto', contentType: type });

const files = () => [...ctx.petFiles.files.keys()];

describe('hora de início e de fim', () => {
  it('em_atendimento grava startedAt, pronto grava readyAt, ambos do servidor', async () => {
    const { appointment } = await tutorWithAppointment();
    expect(appointment.startedAt ?? null).toBeNull();
    const started = await status(appointment.id, 'em_atendimento').expect(201);
    expect(started.body.startedAt).toBeTruthy();
    expect(started.body.readyAt).toBeNull();
    const ready = await status(appointment.id, 'pronto').expect(201);
    expect(ready.body.startedAt).toBe(started.body.startedAt);
    expect(ready.body.readyAt).toBeTruthy();
  });

  it('transição inválida dá 409 e não grava hora', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'pronto').expect(409);
    const after = (
      await ctx
        .http()
        .get(`/v1/appointments/${appointment.id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as Appointment;
    expect(after.status).toBe('agendado');
    expect(after.startedAt).toBeNull();
    expect(after.readyAt).toBeNull();
  });
});

describe('foto do atendimento', () => {
  it('só com o atendimento em andamento ou pronto: antes disso dá 409', async () => {
    const { appointment } = await tutorWithAppointment();
    await photo(appointment.id, await jpeg()).expect(409);
    expect(files()).toHaveLength(0);
  });

  it('salva um JPEG de 4 MB com a chave loja/ano/mês e o app recebe o link de 10 minutos', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    const big = await bigJpeg();
    expect(big.length).toBeGreaterThan(3.5 * MB);
    expect(big.length).toBeLessThan(5 * MB);
    const res = await photo(appointment.id, big).expect(201);
    expect(res.body.photoUrl).toContain(`X-Amz-Expires=${APPOINTMENT_PHOTO_URL_TTL_SECONDS}`);
    expect(res.body).not.toHaveProperty('photoKey');
    const [key] = files();
    expect(key).toMatch(/^[0-9a-f-]{36}\/2026\/11\/.+\.jpg$/);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: appointment.id },
      select: { photoKey: true },
    });
    expect(row.photoKey).toBe(key);
  });

  it('6 MB e PDF dão 400 e nada é gravado', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    const six = await photo(appointment.id, Buffer.alloc(6 * MB, 1)).expect(400);
    expect(six.body.code).toBe('INVALID_MEDIA');
    await photo(appointment.id, Buffer.from('%PDF-1.4 teste'), 'application/pdf').expect(400);
    expect(files()).toHaveLength(0);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: appointment.id },
      select: { photoKey: true },
    });
    expect(row.photoKey).toBeNull();
  });

  it('trocar a foto deixa 1 arquivo só no armazenamento', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    await photo(appointment.id, await jpeg()).expect(201);
    await photo(appointment.id, await jpeg(800, 800)).expect(201);
    expect(files()).toHaveLength(1);
  });

  it('dois envios ao mesmo tempo deixam 1 arquivo só e o perdedor recebe 409', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    const [a, b] = await Promise.all([photo(appointment.id, await jpeg()), photo(appointment.id, await jpeg(800, 800))]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(files()).toHaveLength(1);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: appointment.id },
      select: { photoKey: true },
    });
    expect(row.photoKey).toBe(files()[0]);
  });

  it('remover apaga o arquivo e limpa a chave', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    await photo(appointment.id, await jpeg()).expect(201);
    const res = await ctx
      .http()
      .delete(`/v1/appointments/${appointment.id}/photo`)
      .set(...bearer(owner))
      .expect(200);
    expect(res.body.photoUrl).toBeNull();
    expect(files()).toHaveLength(0);
  });

  it('R2 fora do ar ao gravar dá 502 e o atendimento não muda', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    ctx.petFiles.failPut = true;
    await photo(appointment.id, await jpeg()).expect(502);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: appointment.id },
      select: { photoKey: true },
    });
    expect(row.photoKey).toBeNull();
  });

  it('atendimento de outra loja dá 404', async () => {
    const { appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    const other = await signup(ctx);
    await ctx
      .http()
      .post(`/v1/appointments/${appointment.id}/photo`)
      .set(...bearer(other))
      .attach('file', await jpeg(), { filename: 'foto', contentType: 'image/jpeg' })
      .expect(404);
    expect(files()).toHaveLength(0);
  });
});

describe('área do tutor', () => {
  it('mostra a hora de pronto e a foto por link de 10 minutos; outro tutor recebe 404', async () => {
    const { appointment, token } = await tutorWithAppointment();
    const other = await tutorWithAppointment('2026-11-12T09:00:00-03:00');
    await status(appointment.id, 'em_atendimento').expect(201);
    await status(appointment.id, 'pronto').expect(201);
    await photo(appointment.id, await jpeg()).expect(201);

    const me = (
      await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${token}`).expect(200)
    ).body as TutorMe;
    const mine = me.upcoming.concat(me.past).find((a) => a.id === appointment.id)!;
    expect(mine.startedAt).toBeTruthy();
    expect(mine.readyAt).toBeTruthy();
    expect(mine.photoUrl).toContain(`X-Amz-Expires=${APPOINTMENT_PHOTO_URL_TTL_SECONDS}`);
    expect(ctx.petFiles.ttls).toContain(APPOINTMENT_PHOTO_URL_TTL_SECONDS);
    expect(ctx.petFiles.serve(mine.photoUrl!)).not.toBeNull();

    const fresh = await ctx
      .http()
      .get(`/v1/tutor/appointments/${appointment.id}/photo`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(fresh.body.photoUrl).toContain('X-Amz-Signature');
    await ctx
      .http()
      .get(`/v1/tutor/appointments/${appointment.id}/photo`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);
  });
});

describe('pronto depois do horário previsto', () => {
  it('o tutor continua vendo "pronto" e a foto em próximos, mesmo com o fim previsto já passado', async () => {
    const { appointment, token } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    await status(appointment.id, 'pronto').expect(201);
    await photo(appointment.id, await jpeg()).expect(201);
    // O atendimento ia até 13:00Z; a equipe marcou pronto depois disso.
    ctx.clock.set('2026-11-11T13:10:00Z');
    const me = (
      await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${token}`).expect(200)
    ).body as TutorMe;
    const mine = me.upcoming.find((a) => a.id === appointment.id);
    expect(mine?.status).toBe('pronto');
    expect(mine?.photoUrl).toContain('X-Amz-Signature');
    expect(me.past.some((a) => a.id === appointment.id)).toBe(false);
    // Concluído sai de próximos.
    await status(appointment.id, 'concluido').expect(201);
    const after = (
      await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${token}`).expect(200)
    ).body as TutorMe;
    expect(after.upcoming.some((a) => a.id === appointment.id)).toBe(false);
  });
});

describe('limpeza das fotos', () => {
  it('excluir o cliente apaga as fotos dos atendimentos dele', async () => {
    const { client, appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    await photo(appointment.id, await jpeg()).expect(201);
    expect(files()).toHaveLength(1);
    await ctx
      .http()
      .delete(`/v1/clients/${client.id}`)
      .set(...bearer(owner))
      .expect(204);
    expect(files()).toHaveLength(0);
  });

  it('remover o pet na edição do cliente apaga as fotos dos atendimentos dele', async () => {
    const { client, appointment } = await tutorWithAppointment();
    await status(appointment.id, 'em_atendimento').expect(201);
    await photo(appointment.id, await jpeg()).expect(201);
    await ctx
      .http()
      .put(`/v1/clients/${client.id}`)
      .set(...bearer(owner))
      .send({ name: client.name, email: client.email, pets: [{ name: 'Novo', species: 'gato' }] })
      .expect(200);
    expect(files()).toHaveLength(0);
  });

  it('zerar a demo deixa 0 fotos da loja demo', async () => {
    await ctx.http().post('/v1/auth/demo').expect(200);
    const shop = await ctx.prisma.shop.findFirstOrThrow({ where: { isDemo: true }, select: { id: true } });
    // O atendimento nasce aqui: os dados de exemplo da demo dependem da data e podem vir sem atendimento.
    const client = await ctx.prisma.client.create({ data: { shopId: shop.id, name: 'Tutor do teste do banho' } });
    const pet = await ctx.prisma.pet.create({ data: { clientId: client.id, name: 'Bidu', species: 'cao' } });
    const service = await ctx.prisma.product.create({
      data: { shopId: shop.id, name: 'Banho do teste', category: 'servico', price: 5000, cost: 1500 },
    });
    const appt = await ctx.prisma.appointment.create({
      data: {
        shopId: shop.id,
        clientId: client.id,
        petId: pet.id,
        serviceId: service.id,
        startsAt: new Date('2026-11-11T12:00:00Z'),
        endsAt: new Date('2026-11-11T13:00:00Z'),
        status: 'em_atendimento',
        price: 5000,
      },
    });
    const key = `${shop.id}/2026/11/${appt.id}-teste.jpg`;
    await ctx.petFiles.put(key, Buffer.from('x'), 'image/jpeg');
    await ctx.prisma.appointment.update({ where: { id: appt.id }, data: { photoKey: key } });
    expect(ctx.petFiles.list(shop.id)).toHaveLength(1);
    await ctx.app.get(DemoService).reset();
    expect(ctx.petFiles.list(shop.id)).toHaveLength(0);
  });
});

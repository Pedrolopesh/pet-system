import type { AuthResponse, TutorPetDay } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, signup, uniqueEmail } from './helpers.js';

// PET-232: dia aberto do pet para o tutor. O relógio do teste fica em NOW (10/11, 12h em Brasília).
const DAY = '2026-11-10';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;
let serviceId: string;
let ana: { email: string; bidu: string; rex: string; clientId: string };
let beto: { email: string; mel: string; clientId: string };
const tokens = new Map<string, string>();

async function newClient(name: string, pets: string[]) {
  const email = uniqueEmail(name.toLowerCase());
  const body = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name, phone: '11999990000', email, pets: pets.map((p) => ({ name: p, species: 'cao' })) })
      .expect(201)
  ).body as { id: string; pets: { id: string; name: string }[] };
  return { email, clientId: body.id, ids: Object.fromEntries(body.pets.map((p) => [p.name, p.id])) };
}

async function token(email: string): Promise<string> {
  const cached = tokens.get(email);
  if (cached) return cached;
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const s = (await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200))
    .body as { token: string };
  tokens.set(email, s.token);
  return s.token;
}

const getDay = (tk: string, query: string) =>
  ctx.http().get(`/v1/tutor/diary/day${query}`).set('Authorization', `Bearer ${tk}`);

async function post(petIds: string[], moment: string | null, media: number, kind = 'foto', day = DAY) {
  const author = await ctx.prisma.user.findFirstOrThrow({ where: { shopId: owner.shop.id } });
  return ctx.prisma.diaryPost.create({
    data: {
      shopId: owner.shop.id,
      authorId: author.id,
      day,
      caption: moment ?? 'relato',
      moment,
      pets: { create: petIds.map((petId) => ({ petId, shopId: owner.shop.id })) },
      media: {
        create: Array.from({ length: media }, (_, i) => ({
          kind,
          objectKey: `shops/${owner.shop.id}/diary/${Math.random()}`,
          url: `https://media.test/${Math.random()}`,
          contentType: kind === 'video' ? 'video/mp4' : 'image/jpeg',
          sizeBytes: 100,
          position: i,
        })),
      },
    },
  });
}

const visit = (petId: string, clientId: string, times: { arrivedAt?: Date; readyAt?: Date; departedAt?: Date }) =>
  ctx.prisma.appointment.create({
    data: {
      shopId: owner.shop.id,
      clientId,
      petId,
      serviceId,
      startsAt: new Date('2026-11-10T11:00:00Z'),
      endsAt: new Date('2026-11-10T21:00:00Z'),
      price: 8000,
      status: 'em_atendimento',
      ...times,
    },
  });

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
  serviceId = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        category: 'servico',
        cost: 0,
        stock: null,
        durationMinutes: 600,
        name: 'Creche',
        price: 8000,
        billingType: 'diaria',
        serviceLine: 'creche',
        occupiesSlot: true,
      })
      .expect(201)
  ).body.id;
  const a = await newClient('Ana', ['Bidu', 'Rex']);
  ana = { email: a.email, bidu: a.ids.Bidu!, rex: a.ids.Rex!, clientId: a.clientId };
  const b = await newClient('Beto', ['Mel']);
  beto = { email: b.email, mel: b.ids.Mel!, clientId: b.clientId };
});
afterAll(async () => ctx.app.close());
beforeEach(async () => {
  ctx.clock.set(NOW);
  await ctx.prisma.diaryPost.deleteMany();
  await ctx.prisma.appointment.deleteMany();
});

describe('dia aberto do pet', () => {
  it('o dia da Mel traz os 3 posts com momento e as 3 mídias', async () => {
    await post([beto.mel], 'almoco', 2);
    await post([beto.mel], 'passeio', 1, 'video');
    await post([beto.mel], null, 0);
    const res = await getDay(await token(beto.email), `?petId=${beto.mel}`).expect(200);
    const day = res.body as TutorPetDay;
    expect(day.day).toBe(DAY);
    expect(day.posts.map((p) => p.moment)).toEqual(['almoco', 'passeio', null]);
    const almoco = day.posts.find((p) => p.moment === 'almoco')!;
    expect(almoco.media.map((m) => m.kind)).toEqual(['foto', 'foto']);
    expect(day.posts.find((p) => p.moment === 'passeio')!.media[0]!.kind).toBe('video');
    expect(day.posts.flatMap((p) => p.media)).toHaveLength(3);
  });

  it('só com a entrada, pronto e saída ficam pendentes; com os três, todos têm horário', async () => {
    const arrivedAt = new Date('2026-11-10T11:30:00Z');
    const v = await visit(beto.mel, beto.clientId, { arrivedAt });
    const tk = await token(beto.email);
    let s = ((await getDay(tk, `?petId=${beto.mel}`).expect(200)).body as TutorPetDay).status;
    expect(s).toEqual({ arrivedAt: arrivedAt.toISOString(), readyAt: null, departedAt: null });

    const readyAt = new Date('2026-11-10T20:00:00Z');
    const departedAt = new Date('2026-11-10T20:30:00Z');
    await ctx.prisma.appointment.update({ where: { id: v.id }, data: { readyAt, departedAt } });
    s = ((await getDay(tk, `?petId=${beto.mel}`).expect(200)).body as TutorPetDay).status;
    expect(s).toEqual({
      arrivedAt: arrivedAt.toISOString(),
      readyAt: readyAt.toISOString(),
      departedAt: departedAt.toISOString(),
    });
  });

  it('dia sem post e sem atendimento responde 200 com lista vazia e etapas pendentes', async () => {
    const res = await getDay(await token(beto.email), `?petId=${beto.mel}`).expect(200);
    expect(res.body).toEqual({
      petId: beto.mel,
      day: DAY,
      status: { arrivedAt: null, readyAt: null, departedAt: null },
      posts: [],
    });
  });

  it('pede outro dia pela data e ignora posts de outros dias', async () => {
    await post([beto.mel], 'almoco', 1, 'foto', '2026-11-09');
    const tk = await token(beto.email);
    expect(((await getDay(tk, `?petId=${beto.mel}`).expect(200)).body as TutorPetDay).posts).toHaveLength(0);
    const ontem = (await getDay(tk, `?petId=${beto.mel}&day=2026-11-09`).expect(200)).body as TutorPetDay;
    expect(ontem.posts).toHaveLength(1);
  });

  it('pet de outro tutor devolve 404, e o dia de outra loja também', async () => {
    await post([beto.mel], 'almoco', 1);
    await getDay(await token(ana.email), `?petId=${beto.mel}`).expect(404);

    const other = await signup(ctx);
    const otherSlug = `creche-${other.shop.id.slice(0, 8)}`;
    await ctx
      .http()
      .patch('/v1/account/booking')
      .set(...bearer(other))
      .send({ slug: otherSlug, bookingEnabled: true })
      .expect(200);
    const email = uniqueEmail('forasteiro');
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(other))
      .send({ name: 'Fora', phone: '11999990001', email, pets: [{ name: 'Lua', species: 'cao' }] })
      .expect(201);
    await ctx.http().post(`/v1/public/shops/${otherSlug}/code`).send({ email }).expect(202);
    const code = ctx.mailer.lastCode(email)!;
    const session = (await ctx.http().post(`/v1/public/shops/${otherSlug}/verify`).send({ email, code }).expect(200))
      .body as { token: string };
    await getDay(session.token, `?petId=${beto.mel}`).expect(404);
  });

  it('o escopo vem do token: sem login dá 401 e sem petId dá 400', async () => {
    await ctx.http().get(`/v1/tutor/diary/day?petId=${beto.mel}`).expect(401);
    await getDay(await token(beto.email), '').expect(400);
    await getDay(await token(beto.email), `?petId=${beto.mel}&day=10-11-2026`).expect(400);
  });

  it('tutor com 2 pets vê só os posts do pet escolhido', async () => {
    await post([ana.bidu], 'passeio', 1);
    await post([ana.rex], 'esteira', 1);
    const tk = await token(ana.email);
    const bidu = (await getDay(tk, `?petId=${ana.bidu}`).expect(200)).body as TutorPetDay;
    const rex = (await getDay(tk, `?petId=${ana.rex}`).expect(200)).body as TutorPetDay;
    expect(bidu.posts.map((p) => p.moment)).toEqual(['passeio']);
    expect(rex.posts.map((p) => p.moment)).toEqual(['esteira']);
  });

  it('post apagado não aparece e pet de outro tutor no mesmo post não vaza', async () => {
    const p = await post([beto.mel, ana.bidu], 'almoco', 1);
    const tk = await token(ana.email);
    const body = (await getDay(tk, `?petId=${ana.bidu}`).expect(200)).body as TutorPetDay;
    expect(body.posts[0]!.pets.map((x) => x.id)).toEqual([ana.bidu]);
    await ctx.prisma.diaryPost.update({ where: { id: p.id }, data: { deletedAt: new Date() } });
    expect(((await getDay(tk, `?petId=${ana.bidu}`).expect(200)).body as TutorPetDay).posts).toHaveLength(0);
  });

  it('post antigo sem momento continua no diário atual', async () => {
    await post([beto.mel], null, 1);
    const tk = await token(beto.email);
    const list = (await ctx.http().get('/v1/tutor/diary').set('Authorization', `Bearer ${tk}`).expect(200))
      .body as { id: string }[];
    expect(list).toHaveLength(1);
  });
});

import type { AuthResponse, CalendarItem, TutorSession } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let manager: AuthResponse;
let attendant: AuthResponse;
let otherOwner: AuthResponse;
let slug: string;
let otherSlug: string;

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

async function enableBooking(session: AuthResponse, prefix: string): Promise<string> {
  const s = `${prefix}-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(session))
    .send({ slug: s, bookingEnabled: true })
    .expect(200);
  return s;
}

/** Entra no portal da loja por código e completa o cadastro. */
async function tutorToken(shopSlug: string): Promise<string> {
  const email = uniqueEmail('tutor');
  await ctx.http().post(`/v1/public/shops/${shopSlug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  let session = (
    await ctx.http().post(`/v1/public/shops/${shopSlug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  if (!session.registered) {
    session = (
      await ctx
        .http()
        .post('/v1/tutor/profile')
        .set('Authorization', `Bearer ${session.token}`)
        .send({ name: 'Tutor', phone: '11988887777', pet: { name: 'Bolinha', species: 'cao', breed: '' } })
        .expect(200)
    ).body as TutorSession;
  }
  return session.token;
}

const post = (session: AuthResponse, body: object) =>
  ctx.http().post('/v1/calendario').set(...bearer(session)).send(body);
const list = async (session: AuthResponse): Promise<CalendarItem[]> =>
  (await ctx.http().get('/v1/calendario').set(...bearer(session)).expect(200)).body as CalendarItem[];
const tutorList = async (token: string): Promise<CalendarItem[]> =>
  (await ctx.http().get('/v1/tutor/calendar').set('Authorization', `Bearer ${token}`).expect(200))
    .body as CalendarItem[];

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  otherOwner = await signup(ctx);
  manager = await invite('gerente', 'Gerente');
  attendant = await invite('atendente', 'Atendente');
  slug = await enableBooking(owner, 'cal-a');
  otherSlug = await enableBooking(otherOwner, 'cal-b');
});
beforeEach(() => ctx.clock.set(NOW));
afterAll(async () => ctx.app.close());

describe('Calendário da creche', () => {
  it('dono cadastra os três tipos e eles voltam na listagem com o tipo certo', async () => {
    const ferias = await post(owner, { kind: 'sem_creche', startDay: '2027-01-20', endDay: '2027-01-24' }).expect(201);
    const natal = await post(owner, { kind: 'sem_transporte', startDay: '2026-12-24' }).expect(201);
    const festa = await post(owner, {
      kind: 'evento',
      startDay: '2027-02-15',
      title: 'Festa da creche',
      description: 'Com bolo e fotos',
    }).expect(201);
    expect(ferias.body).toMatchObject({ kind: 'sem_creche', endDay: '2027-01-24', title: 'Dia sem creche' });
    expect(natal.body).toMatchObject({ kind: 'sem_transporte', endDay: null, title: 'Dia sem transporte' });
    expect(festa.body).toMatchObject({ kind: 'evento', title: 'Festa da creche', description: 'Com bolo e fotos' });

    const items = await list(owner);
    expect(items.map((i) => i.kind)).toEqual(['sem_transporte', 'sem_creche', 'evento']);
    expect(items.map((i) => i.startDay)).toEqual(['2026-12-24', '2027-01-20', '2027-02-15']);
  });

  it('recusa fim antes do início, item sem tipo e evento sem título, sem gravar nada', async () => {
    const before = await ctx.prisma.calendarItem.count();
    await post(owner, { kind: 'sem_creche', startDay: '2027-01-24', endDay: '2027-01-20' }).expect(400);
    await post(owner, { startDay: '2027-01-24' }).expect(400);
    await post(owner, { kind: 'evento', startDay: '2027-02-15' }).expect(400);
    await post(owner, { kind: 'evento', startDay: '2027-02-15', title: '   ' }).expect(400);
    await post(owner, { kind: 'sem_creche', startDay: '2027-02-31' }).expect(400);
    expect(await ctx.prisma.calendarItem.count()).toBe(before);
  });

  it('tipos fechados ignoram título e descrição enviados', async () => {
    const res = await post(owner, { kind: 'sem_creche', startDay: '2027-03-01', title: 'x', description: 'y' }).expect(201);
    expect(res.body).toMatchObject({ title: 'Dia sem creche', description: null });
    const row = await ctx.prisma.calendarItem.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.title).toBeNull();
  });

  it('gerente cria e edita; atendente recebe 403 em criar, editar e remover; sem login é 401', async () => {
    const created = await post(manager, { kind: 'evento', startDay: '2027-04-10', title: 'Passeio' }).expect(201);
    const id = created.body.id as string;
    const edited = await ctx
      .http()
      .patch(`/v1/calendario/${id}`)
      .set(...bearer(manager))
      .send({ kind: 'evento', startDay: '2027-04-11', endDay: '2027-04-12', title: 'Passeio no parque' })
      .expect(200);
    expect(edited.body).toMatchObject({ startDay: '2027-04-11', endDay: '2027-04-12', title: 'Passeio no parque' });

    await post(attendant, { kind: 'sem_creche', startDay: '2027-05-01' }).expect(403);
    await ctx
      .http()
      .patch(`/v1/calendario/${id}`)
      .set(...bearer(attendant))
      .send({ kind: 'sem_creche', startDay: '2027-05-01' })
      .expect(403);
    await ctx.http().delete(`/v1/calendario/${id}`).set(...bearer(attendant)).expect(403);
    await ctx.http().post('/v1/calendario').send({ kind: 'sem_creche', startDay: '2027-05-01' }).expect(401);
    // A atendente enxerga o calendário, só não mexe.
    expect((await list(attendant)).some((i) => i.id === id)).toBe(true);
    // Edição com dados inválidos é 400 e não muda nada.
    await ctx
      .http()
      .patch(`/v1/calendario/${id}`)
      .set(...bearer(manager))
      .send({ kind: 'evento', startDay: '2027-04-11', endDay: '2027-04-01', title: 'x' })
      .expect(400);
    expect((await list(owner)).find((i) => i.id === id)?.title).toBe('Passeio no parque');
  });

  it('remover só preenche removedAt: o item sai da equipe e do tutor e continua no banco', async () => {
    const created = await post(owner, { kind: 'sem_transporte', startDay: '2027-06-10' }).expect(201);
    const id = created.body.id as string;
    const token = await tutorToken(slug);
    expect((await tutorList(token)).some((i) => i.id === id)).toBe(true);

    await ctx.http().delete(`/v1/calendario/${id}`).set(...bearer(manager)).expect(204);

    const row = await ctx.prisma.calendarItem.findUnique({ where: { id } });
    expect(row?.removedAt).toBeInstanceOf(Date);
    expect((await list(owner)).some((i) => i.id === id)).toBe(false);
    expect((await list(manager)).some((i) => i.id === id)).toBe(false);
    expect((await tutorList(token)).some((i) => i.id === id)).toBe(false);
    // Já removido: editar ou remover de novo é 404.
    await ctx.http().delete(`/v1/calendario/${id}`).set(...bearer(owner)).expect(404);
    await ctx
      .http()
      .patch(`/v1/calendario/${id}`)
      .set(...bearer(owner))
      .send({ kind: 'sem_transporte', startDay: '2027-06-11' })
      .expect(404);
  });

  it('tutor vê os itens da própria loja; o tutor de outra loja vê zero e nada cruza entre lojas', async () => {
    const mine = await tutorList(await tutorToken(slug));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.map((i) => i.id).sort()).toEqual((await list(owner)).map((i) => i.id).sort());

    expect(await tutorList(await tutorToken(otherSlug))).toEqual([]);
    expect(await list(otherOwner)).toEqual([]);

    // Equipe da outra loja não mexe em item daqui.
    const id = mine[0]!.id;
    await ctx.http().delete(`/v1/calendario/${id}`).set(...bearer(otherOwner)).expect(404);
    await ctx
      .http()
      .patch(`/v1/calendario/${id}`)
      .set(...bearer(otherOwner))
      .send({ kind: 'sem_creche', startDay: '2027-07-01' })
      .expect(404);
    expect((await ctx.prisma.calendarItem.findUniqueOrThrow({ where: { id } })).removedAt).toBeNull();
  });

  it('tutor não escreve no calendário e a rota exige o login do tutor', async () => {
    const token = await tutorToken(slug);
    await ctx
      .http()
      .post('/v1/tutor/calendar')
      .set('Authorization', `Bearer ${token}`)
      .send({ kind: 'sem_creche', startDay: '2027-08-01' })
      .expect(404);
    await ctx.http().post('/v1/calendario').set('Authorization', `Bearer ${token}`).send({ kind: 'sem_creche', startDay: '2027-08-01' }).expect(401);
    await ctx.http().get('/v1/tutor/calendar').expect(401);
  });
});

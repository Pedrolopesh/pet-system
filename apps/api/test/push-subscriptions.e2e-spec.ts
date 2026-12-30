import type {
  AuthResponse,
  PushSubscriptionView,
  TutorSession,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;

const T = (token: string) => ({ Authorization: `Bearer ${token}` });
const stamp = Date.now().toString(36);

async function shopWith(name: string) {
  const session = await signup(ctx);
  const s = `${name}-${stamp}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(session))
    .send({ slug: s, bookingEnabled: true })
    .expect(200);
  return { session, slug: s };
}

/** Tutor logado no portal; com `complete` já tem cadastro (clientId), sem ele não tem. */
async function tutor(shopSlug: string, complete: boolean) {
  const email = uniqueEmail('tutor');
  await ctx.http().post(`/v1/public/shops/${shopSlug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  let s = (
    await ctx.http().post(`/v1/public/shops/${shopSlug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  if (complete) {
    s = (
      await ctx
        .http()
        .post('/v1/tutor/profile')
        .set(T(s.token))
        .send({ name: 'Marina Souza', phone: '(48) 99999-1111', pet: { name: 'Thor', species: 'cao' } }) // scan-allow: telefone falso
        .expect(200)
    ).body as TutorSession;
  }
  return s.token;
}

const endpointA = 'https://push.example.com/send/aparelho-a';
const endpointB = 'https://push.example.com/send/aparelho-b';
const sub = (endpoint: string, extra: Record<string, unknown> = {}) => ({
  endpoint,
  keys: { p256dh: 'chave-p256dh-a', auth: 'segredo-auth-a' }, // scan-allow: fake
  ...extra,
});
const subscribe = (token: string, body: unknown) =>
  ctx.http().post('/v1/tutor/push/inscricoes').set(T(token)).send(body as object);
const list = async (token: string) =>
  (await ctx.http().get('/v1/tutor/push/inscricoes').set(T(token)).expect(200))
    .body as PushSubscriptionView[];
const cancel = (token: string, endpoint: string) =>
  ctx.http().post('/v1/tutor/push/inscricoes/cancelar').set(T(token)).send({ endpoint });

describe('inscrição de push do tutor (PET-206)', () => {
  beforeAll(async () => {
    ctx = await createTestApp();
    owner = await signup(ctx);
    slug = `push-${stamp}`;
    await ctx
      .http()
      .patch('/v1/account/booking')
      .set(...bearer(owner))
      .send({ slug, bookingEnabled: true })
      .expect(200);
  });
  afterAll(async () => ctx.app.close());

  it('salva sem chave VAPID: a lista mostra 1 registro e a chave pública responde 503', async () => {
    const token = await tutor(slug, true);
    const res = await subscribe(token, sub(endpointA, { expirationTime: 1893456000000 })).expect(200);
    expect(res.body).toMatchObject({
      endpoint: endpointA,
      p256dh: 'chave-p256dh-a',
      auth: 'segredo-auth-a',
      expirationTime: 1893456000000,
    });
    expect(await list(token)).toHaveLength(1);
    const key = await ctx.http().get('/v1/tutor/push/chave').set(T(token)).expect(503);
    expect(key.body.code ?? key.body.error?.code).toBe('PUSH_UNAVAILABLE');
  });

  it('guarda expirationTime nulo quando o navegador não manda', async () => {
    const token = await tutor(slug, true);
    await subscribe(token, sub(endpointA, { expirationTime: null })).expect(200);
    await subscribe(token, sub(endpointB)).expect(200);
    const rows = await list(token);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.expirationTime === null)).toBe(true);
  });

  it('enviar de novo atualiza o mesmo registro: 1 por loja, tutor e endpoint', async () => {
    const token = await tutor(slug, true);
    const first = (await subscribe(token, sub(endpointA)).expect(200)).body as PushSubscriptionView;
    const again = (
      await subscribe(token, {
        endpoint: endpointA,
        keys: { p256dh: 'chave-nova', auth: 'auth-novo' }, // scan-allow: fake
        expirationTime: 1893456000000,
      }).expect(200)
    ).body as PushSubscriptionView;
    expect(again.id).toBe(first.id);
    const rows = await list(token);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ p256dh: 'chave-nova', auth: 'auth-novo', expirationTime: 1893456000000 });
  });

  it('outro tutor e outra loja com o mesmo endpoint não misturam', async () => {
    const t1 = await tutor(slug, true);
    const t2 = await tutor(slug, true);
    const other = await shopWith('outra');
    const t3 = await tutor(other.slug, true);
    for (const t of [t1, t2, t3]) await subscribe(t, sub(endpointA)).expect(200);
    for (const t of [t1, t2, t3]) expect(await list(t)).toHaveLength(1);
    await cancel(t1, endpointA).expect(200);
    expect(await list(t1)).toHaveLength(0);
    expect(await list(t2)).toHaveLength(1);
    expect(await list(t3)).toHaveLength(1);
    expect(await ctx.prisma.pushSubscription.count({ where: { endpoint: endpointA } })).toBeGreaterThanOrEqual(2);
  });

  it('cancelar remove por endpoint e repetir responde 200', async () => {
    const token = await tutor(slug, true);
    await subscribe(token, sub(endpointA)).expect(200);
    await subscribe(token, sub(endpointB)).expect(200);
    await cancel(token, endpointA).expect(200);
    const rows = await list(token);
    expect(rows.map((r) => r.endpoint)).toEqual([endpointB]);
    await cancel(token, endpointA).expect(200);
  });

  it('sem token responde 401', async () => {
    await ctx.http().post('/v1/tutor/push/inscricoes').send(sub(endpointA)).expect(401);
    await ctx.http().get('/v1/tutor/push/inscricoes').expect(401);
    await ctx.http().post('/v1/tutor/push/inscricoes/cancelar').send({ endpoint: endpointA }).expect(401);
    await ctx.http().get('/v1/tutor/push/chave').expect(401);
  });

  it('sem cadastro completo responde 409', async () => {
    const token = await tutor(slug, false);
    await subscribe(token, sub(endpointA)).expect(409);
    await ctx.http().get('/v1/tutor/push/inscricoes').set(T(token)).expect(409);
    await cancel(token, endpointA).expect(409);
  });

  it('corpo inválido responde 400', async () => {
    const token = await tutor(slug, true);
    await subscribe(token, {}).expect(400);
    await subscribe(token, { endpoint: 'não é url', keys: { p256dh: 'a', auth: 'b' } }).expect(400);
    await subscribe(token, { endpoint: endpointA, keys: { p256dh: '', auth: 'b' } }).expect(400);
    await subscribe(token, sub(endpointA, { expirationTime: 'amanhã' })).expect(400);
    await ctx.http().post('/v1/tutor/push/inscricoes/cancelar').set(T(token)).send({}).expect(400);
  });

  it('o token da loja não serve nas rotas do tutor', async () => {
    await ctx.http().get('/v1/tutor/push/inscricoes').set(...bearer(owner)).expect(401);
  });

  it('apagar o tutor apaga as inscrições em cascade, sem órfãos', async () => {
    const token = await tutor(slug, true);
    const keep = await tutor(slug, true);
    await subscribe(token, sub(endpointA)).expect(200);
    await subscribe(token, sub(endpointB)).expect(200);
    await subscribe(keep, sub(endpointA)).expect(200);
    const me = (await ctx.http().get('/v1/tutor/me').set(T(token)).expect(200)).body as {
      client: { id: string };
    };
    const clientId = me.client.id;
    expect(await ctx.prisma.pushSubscription.count({ where: { clientId } })).toBe(2);
    await ctx.prisma.client.delete({ where: { id: clientId } });
    expect(await ctx.prisma.pushSubscription.count({ where: { clientId } })).toBe(0);
    expect(await list(keep)).toHaveLength(1);
  });
});

import type { AuthResponse, TutorMe, TutorSession } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let manager: AuthResponse;
let attendant: AuthResponse;
let slug: string;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `loja-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  // Um cliente com e-mail e outro sem (sem e-mail não recebe aviso)
  await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name: 'Ana', phone: '11999990000', email: uniqueEmail('ana'), pets: [{ name: 'Bidu', species: 'cao' }] })
    .expect(201);
  await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name: 'Sem e-mail', phone: '11999990001', email: '', pets: [{ name: 'Rex', species: 'cao' }] })
    .expect(201);

  manager = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({
        token: (
          await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role: 'gerente' }).expect(201)
        ).body.token,
        name: 'Gerente',
        email: uniqueEmail('gerente'),
        password: PASSWORD,
      }) // scan-allow: fake
      .expect(201)
  ).body as AuthResponse;

  attendant = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({
        token: (
          await ctx
            .http()
            .post('/v1/account/invites')
            .set(...bearer(owner))
            .send({ role: 'atendente' })
            .expect(201)
        ).body.token,
        name: 'Atendente',
        email: uniqueEmail('atendente'),
        password: PASSWORD,
      }) // scan-allow: fake
      .expect(201)
  ).body as AuthResponse;
});
beforeEach(() => ctx.clock.set(NOW));
afterAll(async () => ctx.app.close());

const send = (session: AuthResponse, body: object) =>
  ctx.http().post('/v1/notices').set(...bearer(session)).send(body);

/** Entra no portal por código e completa o cadastro se for um e-mail novo. */
async function tutorLogin(email = uniqueEmail('tutor')): Promise<{ token: string; me: TutorMe }> {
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
        .send({ name: 'Tutor', phone: '11988887777', pet: { name: 'Bolinha', species: 'cao', breed: '' } })
        .expect(200)
    ).body as TutorSession;
  }
  const me = (
    await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${session.token}`).expect(200)
  ).body as TutorMe;
  return { token: session.token, me };
}

describe('Avisos aos tutores', () => {
  it('dona cria aviso com data, registra e envia e-mail aos clientes com e-mail', async () => {
    ctx.mailer.sent.length = 0;
    const res = await send(owner, { text: 'Amanhã não tem transporte', day: '2026-11-11' }).expect(201);
    expect(res.body).toMatchObject({ text: 'Amanhã não tem transporte', day: '2026-11-11' });
    expect(res.body.author).toBe('Dona');
    const notice = await ctx.prisma.shopNotice.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(notice.sentAt).toBeTruthy();
    const mails = ctx.mailer.sent.filter((m) => m.subject.startsWith('Aviso de'));
    expect(mails.length).toBe(1); // só a Ana tem e-mail
    expect(mails[0]?.text).toContain('Amanhã não tem transporte');
    expect(mails[0]?.text).toContain('vale para o dia 2026-11-11');
  });

  it('gerente envia; atendente recebe 403 e sem login 401', async () => {
    await send(manager, { text: 'Aviso do gerente' }).expect(201);
    await send(attendant, { text: 'não posso' }).expect(403);
    await ctx.http().post('/v1/notices').send({ text: 'sem login' }).expect(401);
  });

  it('aviso sem data (livre) é enviado e aparece no portal normalmente', async () => {
    ctx.mailer.sent.length = 0;
    const res = await send(owner, { text: 'Feriado na semana que vem' }).expect(201);
    expect(res.body.day).toBeNull();
    const mails = ctx.mailer.sent.filter((m) => m.text.includes('Feriado na semana que vem'));
    expect(mails.length).toBe(1);
    expect(mails[0]?.text).not.toContain('vale para o dia');
    const { me } = await tutorLogin();
    expect(me.notices.some((n) => n.text === 'Feriado na semana que vem' && n.day === null)).toBe(true);
    expect(me.notices.some((n) => n.text === 'Amanhã não tem transporte' && n.day === '2026-11-11')).toBe(true);
  });
});

import { createHash } from 'node:crypto';

import type {
  Account,
  AuthResponse,
  DriverInvite,
  DriverSession,
  InviteLink,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DriverAuthService } from '../src/modules/driver/driver-auth.service.js';
import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let gerente: AuthResponse;
let atendente: AuthResponse;
let slug: string;
let otherSlug: string;
let other: AuthResponse;

const tag = Date.now().toString(36);
const PHONE = '11987654321';

const join = async (role: 'gerente' | 'atendente'): Promise<AuthResponse> => {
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
      .send({
        token: link.token,
        name: `Pessoa ${role}`,
        email: uniqueEmail(role),
        password: PASSWORD,
      })
      .expect(201)
  ).body;
};

const setSlug = async (as: AuthResponse, value: string): Promise<void> => {
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(as))
    .send({ slug: value, bookingEnabled: true })
    .expect(200);
};

const invite = (as: AuthResponse, body: unknown = { name: 'Carlos Motorista', phone: PHONE }) =>
  ctx
    .http()
    .post('/v1/account/drivers')
    .set(...bearer(as))
    .send(body as object);

const verify = (shopSlug: string, phone: string, code: string) =>
  ctx.http().post(`/v1/public/shops/${shopSlug}/driver/verify`).send({ phone, code });

const wrong = (code: string): string => (code === '000000' ? '111111' : '000000');

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  other = await signup(ctx);
  gerente = await join('gerente');
  atendente = await join('atendente');
  slug = `moto-${tag}`;
  otherSlug = `moto2-${tag}`;
  await setSlug(owner, slug);
  await setSlug(other, otherSlug);
});

afterAll(async () => {
  await ctx.app.close();
});

describe('convite de motorista (PET-208)', () => {
  it('o dono cadastra e recebe código de 6 dígitos, telefone mascarado e validade', async () => {
    const res = await invite(owner).expect(201);
    const body = res.body as DriverInvite;
    expect(body.code).toMatch(/^\d{6}$/);
    expect(body.phoneMasked).toBe('*******4321');
    expect(body.phoneMasked).not.toContain('98765');
    expect(body.expiresInSeconds).toBe(600);
    expect(Date.parse(body.expiresAt) - ctx.clock.now().getTime()).toBe(600_000);
    expect(body.name).toBe('Carlos Motorista');
  });

  it('dono e gerente geram o código; atendente recebe 403', async () => {
    await invite(gerente, { name: 'Pelo gerente', phone: '11955550001' }).expect(201);
    await invite(atendente).expect(403);
  });

  it('sem login recebe 401', async () => {
    await ctx.http().post('/v1/account/drivers').send({ name: 'X', phone: PHONE }).expect(401);
  });

  it('valida nome e telefone (10 ou 11 dígitos com DDD)', async () => {
    await invite(owner, { name: 'Carlos', phone: '119876543' }).expect(400);
    await invite(owner, { name: 'Carlos', phone: '119876543210' }).expect(400);
    await invite(owner, { name: 'Carlos', phone: 'abc' }).expect(400);
    await invite(owner, { name: '  ', phone: PHONE }).expect(400);
    const ok = await invite(owner, { name: 'Ana', phone: '(11) 3456-7890' }).expect(201);
    expect((ok.body as DriverInvite).phoneMasked).toBe('******7890');
  });

  it('o código fica só como hash no banco', async () => {
    const body = (await invite(owner, { name: 'Hash', phone: '21999990001' }).expect(201))
      .body as DriverInvite;
    const rows = await ctx.prisma.driverLoginCode.findMany({ where: { driverId: body.driverId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.shopId).toBe(
      (await ctx.prisma.driver.findUniqueOrThrow({ where: { id: body.driverId } })).shopId,
    );
    expect(rows[0]!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(body.code);
    expect(rows[0]!.codeHash).not.toBe(createHash('sha256').update(body.code).digest('hex'));
  });

  it('o motorista valida o código e recebe sessão até o fim do dia, de audiência própria', async () => {
    const { code } = (await invite(owner, { name: 'Sessão', phone: '31988880001' }).expect(201))
      .body as DriverInvite;
    const res = await verify(slug, '31988880001', code).expect(200);
    const session = res.body as DriverSession;
    expect(session.expiresIn).toBe(12 * 3600); // meio-dia em São Paulo: faltam 12 h para o fim do dia
    const payload = JSON.parse(Buffer.from(session.token.split('.')[1]!, 'base64url').toString());
    expect(payload.aud).toBe('petsystem-driver');
    expect(payload.exp - payload.iat).toBe(604800);

    const claims = await ctx.app.get(DriverAuthService).verifyToken(session.token);
    expect(claims.driverId).toBeTruthy();
  });

  it('o token do motorista não abre a área da loja, e o da loja não vale como do motorista', async () => {
    const { code } = (await invite(owner, { name: 'Aud', phone: '31988880002' }).expect(201))
      .body as DriverInvite;
    const session = (await verify(slug, '31988880002', code).expect(200)).body as DriverSession;
    for (const path of ['/v1/account', '/v1/appointments','/v1/clients', '/v1/sales']) {
      await ctx.http().get(path).set('Authorization', `Bearer ${session.token}`).expect(403);
    }
    await ctx.http().get('/v1/account').set('Authorization', 'Bearer lixo').expect(401);
    await expect(ctx.app.get(DriverAuthService).verifyToken(owner.accessToken)).rejects.toThrow();
  });

  it('código errado, vencido ou já usado devolve 401 INVALID_CODE', async () => {
    const phone = '31988880003';
    const { code } = (await invite(owner, { name: 'Erros', phone }).expect(201))
      .body as DriverInvite;
    const bad = await verify(slug, phone, wrong(code)).expect(401);
    expect(bad.body.code).toBe('INVALID_CODE');
    expect(bad.body.message).toBe('Código inválido ou vencido. Peça um novo.');
    await verify(slug, phone, code).expect(200);
    expect((await verify(slug, phone, code).expect(401)).body.code).toBe('INVALID_CODE');

    const second = (await invite(owner, { name: 'Erros', phone }).expect(201)).body as DriverInvite;
    ctx.clock.set('2026-11-10T15:10:01Z');
    try {
      expect((await verify(slug, phone, second.code).expect(401)).body.code).toBe('INVALID_CODE');
    } finally {
      ctx.clock.set('2026-11-10T15:00:00Z');
    }
    // telefone que nunca foi convidado
    expect((await verify(slug, '11900000000', '123456').expect(401)).body.code).toBe(
      'INVALID_CODE',
    );
    // loja inexistente
    const missing = await verify('loja-que-nao-existe', phone, '123456').expect(404);
    expect(missing.body.code).toBe('NOT_FOUND');
  });

  it('após 5 tentativas erradas o código é bloqueado, mesmo com o certo', async () => {
    const phone = '31988880004';
    const { code } = (await invite(owner, { name: 'Bloqueio', phone }).expect(201))
      .body as DriverInvite;
    for (let i = 0; i < 5; i += 1) await verify(slug, phone, wrong(code)).expect(401);
    expect((await verify(slug, phone, code).expect(401)).body.code).toBe('INVALID_CODE');
  });

  it('um código novo invalida o anterior e reaproveita o cadastro', async () => {
    const phone = '31988880005';
    const first = (await invite(owner, { name: 'Troca', phone }).expect(201)).body as DriverInvite;
    const second = (await invite(owner, { name: 'Troca', phone }).expect(201)).body as DriverInvite;
    expect(second.driverId).toBe(first.driverId);
    expect(await ctx.prisma.driver.count({ where: { phone, shop: { slug } } })).toBe(1);
    if (first.code !== second.code) {
      await verify(slug, phone, first.code).expect(401);
    }
    await verify(slug, phone, second.code).expect(200);
  });

  it('o 4º código do mesmo telefone em 15 minutos não é criado', async () => {
    const phone = `3198${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
    for (let i = 0; i < 3; i += 1) await invite(owner, { name: 'Limite', phone }).expect(201);
    const fourth = await invite(owner, { name: 'Limite', phone }).expect(429);
    expect(fourth.body.code).toBe('CODE_LIMIT');
    expect(await ctx.prisma.driverLoginCode.count({ where: { driver: { phone } } })).toBe(3);
    ctx.clock.set('2026-11-10T15:15:01Z');
    try {
      await invite(owner, { name: 'Limite', phone }).expect(201);
    } finally {
      ctx.clock.set('2026-11-10T15:00:00Z');
    }
  });

  it('o mesmo telefone em duas lojas cria motoristas independentes', async () => {
    const phone = '41977770001';
    const a = (await invite(owner, { name: 'Loja A', phone }).expect(201)).body as DriverInvite;
    const b = (await invite(other, { name: 'Loja B', phone }).expect(201)).body as DriverInvite;
    expect(a.driverId).not.toBe(b.driverId);
    // o código de uma loja não vale na outra
    if (a.code !== b.code) {
      await verify(otherSlug, phone, a.code).expect(401);
      await verify(slug, phone, b.code).expect(401);
    }
    await verify(slug, phone, a.code).expect(200);
    await verify(otherSlug, phone, b.code).expect(200);
  });

  it('o motorista não entra em users nem no limite do plano', async () => {
    const before = (
      await ctx
        .http()
        .get('/v1/account')
        .set(...bearer(owner))
        .expect(200)
    ).body as Account;
    await invite(owner, { name: 'Fora', phone: '51966660001' }).expect(201);
    const after = (
      await ctx
        .http()
        .get('/v1/account')
        .set(...bearer(owner))
        .expect(200)
    ).body as Account;
    expect(after.usage.users).toBe(before.usage.users);
    expect(after.members.map((m) => m.name)).not.toContain('Fora');
    expect(await ctx.prisma.user.count({ where: { name: 'Fora' } })).toBe(0);
  });

  it('a rota do dia do motorista volta sem paradas e só ele a abre', async () => {
    const { code } = (await invite(owner, { name: 'Rota', phone: '31988880010' }).expect(201))
      .body as DriverInvite;
    const session = (await verify(slug, '31988880010', code).expect(200)).body as DriverSession;
    const res = await ctx
      .http()
      .get('/v1/driver/route/today')
      .set('Authorization', `Bearer ${session.token}`)
      .expect(200);
    expect(res.body.ida.stops).toHaveLength(0);
    expect(res.body.volta.stops).toHaveLength(0);
    expect(res.body.driverName).toBe('Rota');
    expect(res.body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(res.body)).not.toContain('31988880010');
    await ctx.http().get('/v1/driver/route/today').expect(401);
    await ctx
      .http()
      .get('/v1/driver/route/today')
      .set(...bearer(owner))
      .expect(401);
  });

  it('"Mandar um código novo" por motorista invalida o anterior e respeita a loja e o papel', async () => {
    const first = (await invite(owner, { name: 'Novo', phone: '31988880030' }).expect(201))
      .body as DriverInvite;
    const again = (
      await ctx
        .http()
        .post(`/v1/account/drivers/${first.driverId}/code`)
        .set(...bearer(owner))
        .expect(201)
    ).body as DriverInvite;
    expect(again.driverId).toBe(first.driverId);
    expect(again.code).toMatch(/^\d{6}$/);
    if (again.code !== first.code) await verify(slug, '31988880030', first.code).expect(401);
    await verify(slug, '31988880030', again.code).expect(200);
    await ctx
      .http()
      .post(`/v1/account/drivers/${first.driverId}/code`)
      .set(...bearer(other))
      .expect(404);
    await ctx
      .http()
      .post(`/v1/account/drivers/${first.driverId}/code`)
      .set(...bearer(atendente))
      .expect(403);
    await ctx
      .http()
      .post(`/v1/account/drivers/${first.driverId}/code`)
      .set(...bearer(gerente))
      .expect(201);
    await ctx
      .http()
      .post('/v1/account/drivers/nao-e-uuid/code')
      .set(...bearer(owner))
      .expect(400);
  });

  it('a lista da Equipe mostra o estado e só o telefone mascarado, e só o dono vê', async () => {
    const a = (await invite(owner, { name: 'Lista A', phone: '31988880020' }).expect(201))
      .body as DriverInvite;
    await invite(owner, { name: 'Lista B', phone: '31988880021' }).expect(201);
    await verify(slug, '31988880020', a.code).expect(200);
    const res = await ctx
      .http()
      .get('/v1/account/drivers')
      .set(...bearer(owner))
      .expect(200);
    const items = res.body as { name: string; phoneMasked: string; state: string }[];
    expect(items.find((i) => i.name === 'Lista A')?.state).toBe('ativo');
    expect(items.find((i) => i.name === 'Lista B')?.state).toBe('convite_enviado');
    expect(JSON.stringify(items)).not.toContain('3198888002');
    await ctx
      .http()
      .get('/v1/account/drivers')
      .set(...bearer(atendente))
      .expect(403);
    await ctx.http().get('/v1/account/drivers').set(...bearer(gerente)).expect(200);
  });

  it('na demonstração o convite funciona e as outras escritas seguem bloqueadas', async () => {
    const demo = (await ctx.http().post('/v1/auth/demo').expect(200)).body as AuthResponse;
    await invite(demo, { name: 'Demo', phone: `6195${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}` }).expect(201);
    const plan = await ctx
      .http()
      .post('/v1/account/plan')
      .set(...bearer(demo))
      .send({ plan: 'pro' })
      .expect(403);
    expect(plan.body.code).toBe('DEMO_READ_ONLY');
    const inv = await ctx
      .http()
      .post('/v1/account/invites')
      .set(...bearer(demo))
      .send({ role: 'atendente' })
      .expect(403);
    expect(inv.body.code).toBe('DEMO_READ_ONLY');
  });
});

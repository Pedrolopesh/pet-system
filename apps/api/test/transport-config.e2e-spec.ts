import type { AuthResponse } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let manager: AuthResponse;

async function invite(role: 'gerente' | 'atendente'): Promise<AuthResponse> {
  const token = (
    await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role }).expect(201)
  ).body.token as string;
  return (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token, name: role, email: uniqueEmail(role), password: PASSWORD })
      .expect(201)
  ).body as AuthResponse;
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  attendant = await invite('atendente');
  manager = await invite('gerente');
});
afterAll(async () => ctx.app.close());

describe('configuração do transporte (PET-192)', () => {
  it('loja nova nasce com os padrões: busca 7h-8h, entrega 15h-17h, 8 min, aviso com 2, atraso de 15, ordem por dono/gerente/motorista e e-mail sem push', async () => {
    const res = await ctx.http().get('/v1/account').set(...bearer(owner)).expect(200);
    expect(res.body.shop).toMatchObject({
      transportPickupStart: '07:00',
      transportPickupEnd: '08:00',
      transportReturnStart: '15:00',
      transportReturnEnd: '17:00',
      transportMinutesPerStop: 8,
      transportWarnStops: 2,
      transportLateMinutes: 15,
      transportOrderRoles: ['dono', 'gerente', 'motorista'],
      transportEmailWithoutPush: true,
      transportGoEarly: false,
    });
  });

  it('PATCH /account/transport grava e GET /account devolve os novos valores', async () => {
    const res = await ctx
      .http()
      .patch('/v1/account/transport')
      .set(...bearer(manager))
      .send({
        pickupStart: '08:00',
        pickupEnd: '09:00',
        returnStart: '15:00',
        returnEnd: '17:00',
        minutesPerStop: 8,
        warnStops: 2,
        lateMinutes: 15,
        orderRoles: ['dono', 'gerente', 'motorista'],
        emailWithoutPush: true,
      })
      .expect(200);
    expect(res.body.transportPickupStart).toBe('08:00');
    expect(res.body.transportPickupEnd).toBe('09:00');
    const account = await ctx.http().get('/v1/account').set(...bearer(owner)).expect(200);
    expect(account.body.shop.transportPickupStart).toBe('08:00');
    expect(account.body.shop.transportPickupEnd).toBe('09:00');
  });

  it('atendente recebe 403 na rota', async () => {
    await ctx
      .http()
      .patch('/v1/account/transport')
      .set(...bearer(attendant))
      .send({ minutesPerStop: 10 })
      .expect(403);
  });

  it('janela invertida retorna 400 e não grava', async () => {
    await ctx
      .http()
      .patch('/v1/account/transport')
      .set(...bearer(owner))
      .send({ pickupStart: '08:00', pickupEnd: '07:00' })
      .expect(400);
    const account = await ctx.http().get('/v1/account').set(...bearer(owner)).expect(200);
    expect(account.body.shop.transportPickupStart).toBe('08:00');
    expect(account.body.shop.transportPickupEnd).toBe('09:00');
  });

  it('quem pode mudar a ordem precisa ter pelo menos um papel', async () => {
    await ctx
      .http()
      .patch('/v1/account/transport')
      .set(...bearer(owner))
      .send({ orderRoles: [] })
      .expect(400);
  });

  it('segunda loja não toca na primeira', async () => {
    const other = await signup(ctx);
    const res = await ctx
      .http()
      .patch('/v1/account/transport')
      .set(...bearer(other))
      .send({ pickupStart: '06:00', pickupEnd: '07:00', minutesPerStop: 8 })
      .expect(200);
    expect(res.body.transportPickupStart).toBe('06:00');
    const first = await ctx.http().get('/v1/account').set(...bearer(owner)).expect(200);
    expect(first.body.shop.transportPickupStart).toBe('08:00');
    expect(first.body.shop.transportPickupEnd).toBe('09:00');
  });
});

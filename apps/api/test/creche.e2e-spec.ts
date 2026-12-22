import type { AuthResponse, CrechePainel } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
});
afterAll(async () => ctx.app.close());

const painel = async (): Promise<CrechePainel> =>
  (
    await ctx
      .http()
      .get('/v1/creche/painel')
      .set(...bearer(owner))
      .expect(200)
  ).body;

describe('Painel da creche (PET-24)', () => {
  it('sem login recusa', async () => {
    await ctx.http().get('/v1/creche/painel').expect(401);
  });

  it('mostra hoje, os próximos 7 dias e o dia fechado do calendário', async () => {
    await ctx
      .http()
      .patch('/v1/capacity/settings')
      .set(...bearer(owner))
      .send({ daycareCapacity: 40, boardingCapacity: 10, transportSeats: 10 })
      .expect(200);
    const hoje = (await painel()).today;
    const dia = (n: number) => new Date(`${hoje}T12:00:00Z`).getTime() + n * 86_400_000;
    const iso = (n: number) => new Date(dia(n)).toISOString().slice(0, 10);
    await ctx
      .http()
      .post('/v1/calendario')
      .set(...bearer(owner))
      .send({ kind: 'sem_creche', startDay: iso(3) })
      .expect(201);
    await ctx
      .http()
      .post('/v1/calendario')
      .set(...bearer(owner))
      .send({ kind: 'sem_transporte', startDay: iso(1) })
      .expect(201);

    const p = await painel();
    expect(p.daycare).toEqual({ used: 0, limit: 40 });
    expect(p.boarding).toEqual({ used: 0, limit: 10 });
    expect(p.week).toHaveLength(7);
    expect(p.week[0]).toMatchObject({ day: hoje, situation: 'aberta', transport: true });
    expect(p.week[1]).toMatchObject({ transport: false });
    expect(p.week[3]).toMatchObject({ day: iso(3), situation: 'so_hotel' });
    expect(p.nextClosed).toEqual({ day: iso(3), note: '' });
  });

  it('um dia sem hotel nem creche aparece como fechado', async () => {
    const hoje = (await painel()).today;
    const alvo = new Date(new Date(`${hoje}T12:00:00Z`).getTime() + 5 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await ctx
      .http()
      .post('/v1/capacity/exceptions')
      .set(...bearer(owner))
      .send({ day: alvo, daycareCapacity: 0, boardingCapacity: 0 })
      .expect(201);
    await ctx
      .http()
      .post('/v1/calendario')
      .set(...bearer(owner))
      .send({ kind: 'sem_creche', startDay: alvo })
      .expect(201);
    const p = await painel();
    expect(p.week.find((d) => d.day === alvo)?.situation).toBe('fechada');
  });
});

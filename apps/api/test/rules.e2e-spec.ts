import type { AuthResponse, InviteLink, ShopRules } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let other: AuthResponse;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  other = await signup(ctx);
});
afterAll(async () => ctx.app.close());

const member = async (role: 'gerente' | 'atendente'): Promise<AuthResponse> => {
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
      .send({ token: link.token, name: 'Pessoa', email: uniqueEmail(role), password: PASSWORD })
      .expect(201)
  ).body;
};

const get = (s: AuthResponse) =>
  ctx
    .http()
    .get('/v1/account/rules')
    .set(...bearer(s));
const patch = (s: AuthResponse, body: Record<string, unknown>) =>
  ctx
    .http()
    .patch('/v1/account/rules')
    .set(...bearer(s))
    .send(body);

describe('regras da creche', () => {
  it('loja sem regra salva devolve os padrões', async () => {
    const res = await get(owner).expect(200);
    expect(res.body).toEqual({
      daycareSlots: 25,
      boardingSlots: 15,
      vanSeats: 10,
      overbookPercent: 110,
      attendantCanConfirm: null,
      responseHours: null,
      vanWeekdays: null,
      closedWeekdays: [0],
      overbookOnVagas: true,
      blockExpiredVaccine: false,
      puppyMaxMonths: 12,
      smallMaxKg: 10,
      mediumMaxKg: 20,
      turmaSlotsFilhotes: null,
      turmaSlotsPequenos: null,
      turmaSlotsMedios: null,
      turmaSlotsGrandes: null,
    } satisfies ShopRules);
  });

  it('valores inválidos devolvem 400 e não gravam', async () => {
    await patch(owner, { daycareSlots: 0 }).expect(400);
    await patch(owner, { overbookPercent: 99 }).expect(400);
    const res = await get(owner).expect(200);
    expect(res.body.daycareSlots).toBe(25);
  });

  it('dono e gerente salvam; o GET seguinte devolve os novos números', async () => {
    const saved = await patch(owner, { daycareSlots: 30, vanSeats: 8 }).expect(200);
    expect(saved.body).toEqual({
      daycareSlots: 30,
      boardingSlots: 15,
      vanSeats: 8,
      overbookPercent: 110,
      attendantCanConfirm: null,
      responseHours: null,
      vanWeekdays: null,
      closedWeekdays: [0],
      overbookOnVagas: true,
      blockExpiredVaccine: false,
      puppyMaxMonths: 12,
      smallMaxKg: 10,
      mediumMaxKg: 20,
      turmaSlotsFilhotes: null,
      turmaSlotsPequenos: null,
      turmaSlotsMedios: null,
      turmaSlotsGrandes: null,
    });
    const gerente = await member('gerente');
    await patch(gerente, { boardingSlots: 12 }).expect(200);
    const res = await get(owner).expect(200);
    expect(res.body).toMatchObject({ daycareSlots: 30, boardingSlots: 12, vanSeats: 8 });
  });

  it('PET-198: os limites salvos passam a valer na Agenda de vagas', async () => {
    await patch(owner, { daycareSlots: 21, boardingSlots: 9, vanSeats: 4 }).expect(200);
    const shop = await ctx.prisma.shop.findFirstOrThrow({
      where: { id: owner.shop.id },
      select: { daycareCapacity: true, boardingCapacity: true, transportSeats: true },
    });
    expect(shop).toEqual({ daycareCapacity: 21, boardingCapacity: 9, transportSeats: 4 });
  });

  it('atendente não lê nem salva: recebe 403', async () => {
    const atendente = await member('atendente');
    await get(atendente).expect(403);
    await patch(atendente, { daycareSlots: 5 }).expect(403);
  });

  it('mudar o percentual numa loja não muda a outra', async () => {
    await patch(owner, { overbookPercent: 120 }).expect(200);
    expect((await get(owner).expect(200)).body.overbookPercent).toBe(120);
    expect((await get(other).expect(200)).body.overbookPercent).toBe(110);
  });

  it('loja de demonstração só lê', async () => {
    const demo = (await ctx.http().post('/v1/auth/demo').expect(200)).body as AuthResponse;
    await get(demo).expect(200);
    await patch(demo, { daycareSlots: 5 }).expect(403);
  });

  it('as regras saem junto com a loja', async () => {
    const rows = await ctx.prisma.shopRules.count({ where: { shopId: owner.shop.id } });
    expect(rows).toBe(1);
    await ctx.prisma.shop.delete({ where: { id: owner.shop.id } });
    expect(await ctx.prisma.shopRules.count({ where: { shopId: owner.shop.id } })).toBe(0);
  });
});

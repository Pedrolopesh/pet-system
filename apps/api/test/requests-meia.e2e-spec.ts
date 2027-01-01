import type { AuthResponse, Queue, Quote, RequestView, TutorMe, TutorSession } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;

// Datas do card: 03/01/2027 é domingo, 04 segunda, 05 terça e 06 quarta.
const DOM = '2027-01-03';
const SEG = '2027-01-04';
const TER = '2027-01-05';
const QUA = '2027-01-06';
// Datas próprias dos outros testes (a loja é a mesma): qui/sex, seg e ter/qua seguintes.
const QUI = '2027-01-07';
const SEX = '2027-01-08';
const SEG2 = '2027-01-11';
const TER2 = '2027-01-12';
const QUA2 = '2027-01-13';

const product = (body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/products')
    .set(...bearer(owner))
    .send({ category: 'servico', cost: 0, stock: null, durationMinutes: 540, ...body })
    .expect(201)
    .then((r) => r.body.id as string);

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `ctd-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  await product({
    name: 'Creche, diária avulsa',
    price: 8000,
    billingType: 'diaria',
    serviceLine: 'creche',
    occupiesSlot: true,
  });
  await product({
    name: 'Meia Diária de Creche',
    price: 5500,
    billingType: 'diaria',
    serviceLine: 'creche',
    occupiesSlot: true,
    durationMinutes: 300,
  });
  await ctx
    .http()
    .patch('/v1/capacity/settings')
    .set(...bearer(owner))
    .send({ daycareCapacity: 20, boardingCapacity: 2, transportSeats: 1 })
    .expect(200);
  // Atendente só vê: a creche desliga a confirmação do atendente.
  await ctx
    .http()
    .patch('/v1/account/shop')
    .set(...bearer(owner))
    .send({ businessTypes: ['creche'] })
    .expect(200);
  await ctx
    .http()
    .patch('/v1/account/rules')
    .set(...bearer(owner))
    .send({ attendantCanConfirm: false })
    .expect(200);
});
beforeEach(() => ctx.clock.set(NOW));
afterAll(async () => ctx.app.close());

async function tutor(name: string, pet: string) {
  const email = uniqueEmail('tutor');
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  let s = (
    await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  s = (
    await ctx
      .http()
      .post('/v1/tutor/profile')
      .set('Authorization', `Bearer ${s.token}`)
      .send({ name, phone: '(48) 99999-1111', pet: { name: pet, species: 'cao' } })
      .expect(200)
  ) // scan-allow: telefone falso de teste
  .body;
  const me = (
    await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${s.token}`).expect(200)
  ).body as TutorMe;
  return { token: s.token, petId: me.pets[0]!.id };
}
const T = (token: string) => ({ Authorization: `Bearer ${token}` });
const quote = (token: string, body: Record<string, unknown>) =>
  ctx.http().post('/v1/tutor/reservas/orcamento').set(T(token)).send(body);
const send = (token: string, body: Record<string, unknown>) =>
  ctx.http().post('/v1/tutor/reservas/pedidos').set(T(token)).send(body);
const act = (id: string, path: string, body: Record<string, unknown> = {}, session: AuthResponse = owner) =>
  ctx.http().post(`/v1/creche/pedidos/${id}/${path}`).set(...bearer(session)).send(body);
const agenda = async (from: string, days: number) =>
  (
    await ctx
      .http()
      .get(`/v1/appointments?from=${from}&days=${days}`)
      .set(...bearer(owner))
      .expect(200)
  ).body as { id: string; status: string; service: { name: string } }[];

describe('PET-241: meia diária de creche', () => {
  it('domingo bloqueia no orçamento com o motivo; a segunda vira reserva de R$ 55,00 com 1 vaga', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const q = (
      await quote(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: DOM,
        days: [DOM, SEG],
        half: true,
      }).expect(200)
    ).body as Quote;
    expect(q.blocked).toMatch(/não abre em dom 03\/01/);
    expect(q.lines.filter((l) => l.kind === 'meia')).toHaveLength(2);
    expect(q.lines.find((l) => l.day === SEG)).toMatchObject({ kind: 'meia', unit: 5500, total: 5500 });
    await send(a.token, {
      petId: a.petId,
      kind: 'creche',
      startDay: DOM,
      days: [DOM, SEG],
      half: true,
    }).expect(409);
  });

  it('meia diária de 05/01 a 06/01: book() cria 2 atendimentos, 2 vagas e total de R$ 110,00', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: TER,
        days: [TER, QUA],
        half: true,
      }).expect(201)
    ).body as RequestView;
    expect(sent.total).toBe(11000);
    expect(sent.lines.filter((l) => l.kind === 'meia')).toHaveLength(2);
    const done = (await act(sent.id, 'confirmar').expect(201)).body as RequestView;
    expect(done.status).toBe('confirmada');
    const rows = await agenda(TER, 2);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'confirmado')).toBe(true);
    expect(rows.every((r) => r.service.name === 'Meia Diária de Creche')).toBe(true);
  });

  it('pedido gravado pela demonstração com linhas "meiaDiaria" confirma: 2 atendimentos e R$ 110,00', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const pet = await ctx.prisma.pet.findUniqueOrThrow({
      where: { id: a.petId },
      select: { clientId: true, client: { select: { shopId: true } } },
    });
    const meia = await ctx.prisma.product.findFirstOrThrow({
      where: { shopId: pet.client.shopId, name: 'Meia Diária de Creche' },
    });
    const dias = ['2027-01-14', '2027-01-15'];
    const lines = dias.map((d) => ({
      kind: 'meiaDiaria',
      productId: meia.id,
      label: `Meia Diária de Creche · ${d}`,
      day: d,
      qty: 1,
      unit: 5500,
      total: 5500,
    }));
    const row = await ctx.prisma.bookingRequest.create({
      data: {
        shopId: pet.client.shopId,
        clientId: pet.clientId,
        petId: a.petId,
        kind: 'creche',
        startDay: dias[0]!,
        endDay: dias[1]!,
        lines,
        total: 11000,
        snapshot: {
          input: {
            petId: a.petId,
            kind: 'creche',
            startDay: dias[0],
            days: dias,
            half: true,
            extras: [],
            transportId: null,
            ida: false,
            volta: false,
            single: false,
          },
          vanIda: null,
          vanVolta: null,
        },
      },
    });
    const done = (await act(row.id, 'confirmar').expect(201)).body as RequestView;
    expect(done).toMatchObject({ status: 'confirmada', total: 11000 });
    const rows = await agenda(dias[0]!, 2);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.service.name === 'Meia Diária de Creche')).toBe(true);
  });

  it('confirmar com mudança de meia para diária recalcula para 2 × R$ 80,00 e só garante a vaga ao aceitar', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: QUI,
        days: [QUI, SEX],
        half: true,
      }).expect(201)
    ).body as RequestView;
    const prop = (await act(sent.id, 'mudanca', { half: false }).expect(201)).body as RequestView;
    expect(prop.status).toBe('aguardando_tutor');
    expect(prop.proposal).toMatchObject({ total: 16000 });
    expect(prop.proposal?.lines.filter((l) => l.kind === 'creche')).toHaveLength(2);
    // Nenhum dinheiro nem vaga se move antes da aceitação.
    expect(await agenda(QUI, 2)).toHaveLength(0);
    const ok = (
      await ctx
        .http()
        .post(`/v1/tutor/reservas/pedidos/${sent.id}/aceitar`)
        .set(T(a.token))
        .expect(200)
    ).body as RequestView;
    expect(ok).toMatchObject({ status: 'confirmada', total: 16000 });
    expect(await agenda(QUI, 2)).toHaveLength(2);
  });

  it('confirmar revalida o dia fechado: segunda fechada depois do envio barra com 409', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: SEG2,
        days: [SEG2],
        half: true,
      }).expect(201)
    ).body as RequestView;
    await ctx
      .http()
      .patch('/v1/account/rules')
      .set(...bearer(owner))
      .send({ closedWeekdays: [0, 1] })
      .expect(200);
    const blocked = await act(sent.id, 'confirmar').expect(409);
    expect(blocked.body.message).toMatch(/não abre em seg 11\/01/);
    await ctx
      .http()
      .patch('/v1/account/rules')
      .set(...bearer(owner))
      .send({ closedWeekdays: [0] })
      .expect(200);
    await act(sent.id, 'confirmar').expect(201);
  });

  it('atendente vê a fila, mas não confirma; dono e gerente confirmam', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: TER2,
        days: [TER2],
        half: true,
      }).expect(201)
    ).body as RequestView;
    const link = (
      await ctx
        .http()
        .post('/v1/account/invites')
        .set(...bearer(owner))
        .send({ role: 'atendente' })
        .expect(201)
    ).body as { token: string };
    const atendente = (
      await ctx
        .http()
        .post('/v1/auth/invites/accept')
        .send({ token: link.token, name: 'Atendente', email: uniqueEmail('at'), password: PASSWORD })
        .expect(201)
    ).body as AuthResponse;
    await ctx.http().get('/v1/creche/pedidos').set(...bearer(atendente)).expect(200);
    await act(sent.id, 'confirmar', {}, atendente).expect(403);
    await act(sent.id, 'confirmar').expect(201);
  });

  it('fila mostra vagas livres até o teto e a seção aguardando o tutor', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: TER2,
        days: [TER2],
        half: true,
      }).expect(201)
    ).body as RequestView;
    await act(sent.id, 'mudanca', { half: false }).expect(201);
    const b = await tutor('Carlos Lima', 'Bob');
    const pendente = (
      await send(b.token, {
        petId: b.petId,
        kind: 'creche',
        startDay: QUA2,
        days: [QUA2],
        half: true,
      }).expect(201)
    ).body as RequestView;
    const q = (
      await ctx.http().get('/v1/creche/pedidos').set(...bearer(owner)).expect(200)
    ).body as Queue;
    expect(q.waitingTutor.map((r) => r.id)).toContain(sent.id);
    const pending = q.pending.find((p) => p.id === pendente.id)!;
    expect(pending.freeSlots).not.toBeNull();
    expect(pending.slotLimit).toBe(22); // 20 vagas × 110% (teto de encaixe)
  });
});

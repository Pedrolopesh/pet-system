import type {
  AuthResponse,
  Queue,
  Quote,
  QuoteOptions,
  RequestView,
  TutorMe,
  TutorRequests,
  TutorSession,
} from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;
let transportId: string;

// O relógio de teste está em 10/11/2026 às 12h de Brasília.
const D = (n: number) => new Date(Date.UTC(2026, 10, 10 + n, 12)).toISOString().slice(0, 10);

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
  // A loja precisa prestar os serviços que o teste pede (tipos de negócio).
  await ctx.prisma.shop.update({ where: { id: owner.shop.id }, data: { businessTypes: ['creche', 'hotel', 'banho'] } });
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
    name: 'Hotel, diária',
    price: 12000,
    billingType: 'pernoite',
    serviceLine: 'hospedagem',
    occupiesSlot: true,
  });
  await product({
    name: 'Banho e tosa',
    price: 8000,
    durationMinutes: 60,
    billingType: 'diaria',
    serviceLine: 'creche',
    occupiesSlot: false,
  });
  transportId = await product({
    name: 'Transporte, de 5 a 10 km (por trecho)',
    price: 3000,
    billingType: 'transporte',
    serviceLine: 'transporte',
  });
  await ctx
    .http()
    .patch('/v1/capacity/settings')
    .set(...bearer(owner))
    .send({ daycareCapacity: 1, boardingCapacity: 2, transportSeats: 1 })
    .expect(200);
  await ctx
    .http()
    .post('/v1/employees')
    .set(...bearer(owner))
    .send({ name: 'Carla', role: 'atendente' })
    .expect(201);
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
const queue = async () =>
  (
    await ctx
      .http()
      .get('/v1/creche/pedidos')
      .set(...bearer(owner))
      .expect(200)
  ).body as Queue;
const act = (id: string, path: string, body: Record<string, unknown> = {}) =>
  ctx
    .http()
    .post(`/v1/creche/pedidos/${id}/${path}`)
    .set(...bearer(owner))
    .send(body);

describe('Orçamento, pedido de reserva e fila (PET-33)', () => {
  it('opções do orçamento: pets, preços e serviços da creche', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const o = (await ctx.http().get('/v1/tutor/reservas/opcoes').set(T(a.token)).expect(200))
      .body as QuoteOptions;
    expect(o.pets.map((p) => p.name)).toEqual(['Thor']);
    expect(o.daycare).toMatchObject({ price: 8000 });
    expect(o.hotel).toMatchObject({ price: 12000 });
    expect(o.extras.map((e) => e.name)).toEqual(['Banho e tosa']);
    expect(o.transport).toHaveLength(1);
  });

  it('orçamento do hotel: noites, transporte por trecho, total e vagas; sem vaga bloqueia o envio', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const q = (
      await quote(a.token, {
        petId: a.petId,
        kind: 'hotel',
        startDay: D(5),
        endDay: D(8),
        transportId,
        ida: true,
        volta: true,
        extras: [],
      }).expect(200)
    ).body as Quote;
    expect(q.nights).toBe(3);
    expect(q.total).toBe(3 * 12000 + 2 * 3000);
    expect(q.blocked).toBeNull();
    expect(q.checks[0]).toMatchObject({ free: 2, limit: 2, ok: true });
    await quote(a.token, { petId: a.petId, kind: 'hotel', startDay: D(5), endDay: D(5) }).expect(
      400,
    );
    await quote(a.token, {
      petId: a.petId,
      kind: 'hotel',
      startDay: D(5),
      endDay: D(8),
      ida: true,
    }).expect(400);
  });

  it('pedido nasce pendente, aparece na fila da creche e confirmar cria a reserva na agenda', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'creche',
        startDay: D(3),
        days: [D(3)],
        extras: [],
      }).expect(201)
    ).body as RequestView;
    expect(sent).toMatchObject({
      status: 'pendente',
      total: 8000,
      title: expect.stringContaining('Creche'),
    });
    const list = (await ctx.http().get('/v1/tutor/reservas/pedidos').set(T(a.token)).expect(200))
      .body as TutorRequests;
    expect(list.requests[0]!.id).toBe(sent.id);

    const q = await queue();
    expect(q.pending[0]).toMatchObject({ id: sent.id, fits: true, tutorName: 'Ana Souza' });
    expect(q.rules.overbookPercent).toBeGreaterThanOrEqual(100);
    const done = (await act(sent.id, 'confirmar').expect(201)).body as RequestView;
    expect(done.status).toBe('confirmada');
    const agenda = (
      await ctx
        .http()
        .get(`/v1/appointments?from=${D(3)}&days=1`)
        .set(...bearer(owner))
        .expect(200)
    ).body as { notes: string; status: string }[];
    expect(agenda.map((x) => x.status)).toContain('confirmado');
    await act(sent.id, 'confirmar').expect(409);
    // PET-10: uma mudança de situação, um e-mail (o 409 não manda outro).
    expect(ctx.mailer.sent.filter((m) => m.subject.startsWith('Pedido confirmado'))).toHaveLength(1);
  });

  it('dia lotado: o pedido não envia; se lotar depois, a fila avisa, recusa tem motivo e encaixe é do dono', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const b = await tutor('Carlos Lima', 'Bob');
    const c = await tutor('Rita Dias', 'Mel');
    const day = D(4);
    const p1 = (
      await send(a.token, { petId: a.petId, kind: 'creche', startDay: day, days: [day] }).expect(
        201,
      )
    ).body as RequestView;
    const p2 = (
      await send(b.token, { petId: b.petId, kind: 'creche', startDay: day, days: [day] }).expect(
        201,
      )
    ).body as RequestView;
    await act(p1.id, 'confirmar').expect(201);
    await act(p2.id, 'confirmar').expect(409);
    const item = (await queue()).pending.find((x) => x.id === p2.id)!;
    expect(item).toMatchObject({ fits: false, canOverbook: true });
    expect(item.checks[0]!.tone).toBe('danger');
    const q = (
      await quote(c.token, { petId: c.petId, kind: 'creche', startDay: day, days: [day] }).expect(
        200,
      )
    ).body as Quote;
    expect(q.blocked).toMatch(/Sem vaga/);
    await send(c.token, { petId: c.petId, kind: 'creche', startDay: day, days: [day] }).expect(409);

    const over = (await act(p2.id, 'confirmar', { overbook: true }).expect(201))
      .body as RequestView;
    expect(over).toMatchObject({ status: 'confirmada', overCapacity: true });
    const p3 = (
      await send(c.token, { petId: c.petId, kind: 'creche', startDay: D(6), days: [D(6)] }).expect(
        201,
      )
    ).body as RequestView;
    const no = (await act(p3.id, 'recusar', { reason: 'Sem vaga nessa semana' }).expect(201))
      .body as RequestView;
    expect(no).toMatchObject({
      status: 'recusada',
      refusedBy: 'creche',
      refuseReason: 'Sem vaga nessa semana',
    });
    const mail = ctx.mailer.sent.at(-1);
    expect(mail?.subject).toMatch(/^Pedido recusado/);
    expect(mail?.text).toContain('Sem vaga nessa semana');
  });

  it('confirmação com mudança: sem van na ida, o tutor vê o novo total e aceita (vira reserva) ou recusa', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const sent = (
      await send(a.token, {
        petId: a.petId,
        kind: 'hotel',
        startDay: D(8),
        endDay: D(10),
        transportId,
        ida: true,
        volta: true,
      }).expect(201)
    ).body as RequestView;
    expect(sent.total).toBe(2 * 12000 + 2 * 3000);
    await act(sent.id, 'mudanca', { removeLegs: [] }).expect(400);
    const prop = (
      await act(sent.id, 'mudanca', { removeLegs: ['ida'], message: 'Van cheia na ida' }).expect(
        201,
      )
    ).body as RequestView;
    expect(prop).toMatchObject({ status: 'aguardando_tutor' });
    expect(prop.proposal).toMatchObject({
      total: 2 * 12000 + 3000,
      changes: ['Sem transporte na ida'],
      message: 'Van cheia na ida',
    });
    expect(ctx.mailer.sent.at(-1)?.subject).toMatch(/^Mudança proposta/);

    const ok = (
      await ctx
        .http()
        .post(`/v1/tutor/reservas/pedidos/${sent.id}/aceitar`)
        .set(T(a.token))
        .expect(200)
    ).body as RequestView;
    expect(ok).toMatchObject({ status: 'confirmada', total: 2 * 12000 + 3000 });

    const again = (
      await send(a.token, {
        petId: a.petId,
        kind: 'hotel',
        startDay: D(12),
        endDay: D(13),
        transportId,
        ida: true,
      }).expect(201)
    ).body as RequestView;
    await act(again.id, 'mudanca', { removeLegs: ['ida'] }).expect(201);
    const refused = (
      await ctx
        .http()
        .post(`/v1/tutor/reservas/pedidos/${again.id}/recusar`)
        .set(T(a.token))
        .expect(200)
    ).body as RequestView;
    expect(refused).toMatchObject({ status: 'recusada', refusedBy: 'tutor' });
  });

  it('tutor cancela pedido pendente; pedido de outro tutor dá 404', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const b = await tutor('Carlos Lima', 'Bob');
    const sent = (
      await send(a.token, { petId: a.petId, kind: 'creche', startDay: D(9), days: [D(9)] }).expect(
        201,
      )
    ).body as RequestView;
    await ctx
      .http()
      .post(`/v1/tutor/reservas/pedidos/${sent.id}/cancelar`)
      .set(T(b.token))
      .expect(404);
    const c = (
      await ctx
        .http()
        .post(`/v1/tutor/reservas/pedidos/${sent.id}/cancelar`)
        .set(T(a.token))
        .expect(200)
    ).body as RequestView;
    expect(c.status).toBe('cancelada');
    await send(a.token, { petId: b.petId, kind: 'creche', startDay: D(9), days: [D(9)] }).expect(
      404,
    );
  });
});

describe('Pagamento da reserva (PET-6)', () => {
  const pedido = async (token: string, petId: string, n: number) =>
    (await send(token, { petId, kind: 'creche', startDay: D(n), days: [D(n)], extras: [] }).expect(201))
      .body as RequestView;
  const pagar = (id: string, over: Record<string, unknown> = {}, who = owner) =>
    ctx
      .http()
      .post(`/v1/creche/pedidos/${id}/pagamento`)
      .set(...bearer(who))
      .send({ amount: 8000, day: D(0), method: 'pix', receipt: 'E123 abc', ...over });

  it('registra sem confirmar, mostra ao tutor e recusa o mesmo comprovante em outra reserva', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const um = await pedido(a.token, a.petId, 10);
    const dois = await pedido(a.token, a.petId, 11);
    const pago = (await pagar(um.id).expect(201)).body as RequestView;
    expect(pago.status).toBe('pendente');
    expect(pago.payment).toMatchObject({ amount: 8000, method: 'pix', receipt: 'E123ABC' });
    const list = (await ctx.http().get('/v1/tutor/reservas/pedidos').set(T(a.token)).expect(200))
      .body as TutorRequests;
    expect(list.requests.find((r) => r.id === um.id)!.payment).toMatchObject({ amount: 8000 });
    await pagar(um.id, { receipt: 'OUTRO1' }).expect(409);
    const rep = await pagar(dois.id, { receipt: 'e123abc' }).expect(409);
    expect(JSON.stringify(rep.body)).toContain('Thor');
    const done = (await act(dois.id, 'confirmar').expect(201)).body as RequestView;
    expect(done.payment).toBeNull();
    await pagar(dois.id, { day: D(2), receipt: 'FUTURO1' }).expect(400);
  });

  it('outra loja não enxerga o pedido', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const um = await pedido(a.token, a.petId, 13);
    const outra = await signup(ctx);
    await pagar(um.id, { receipt: 'ZZZ999' }, outra).expect(404);
  });

  it('desfazer apaga a anotação e libera o comprovante; sem anotação responde 409', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const um = await pedido(a.token, a.petId, 14);
    const desfazer = (who = owner) =>
      ctx
        .http()
        .delete(`/v1/creche/pedidos/${um.id}/pagamento`)
        .set(...bearer(who));
    await desfazer().expect(409);
    await pagar(um.id, { receipt: 'DESF001' }).expect(201);
    await desfazer(await signup(ctx)).expect(404);
    const limpo = (await desfazer().expect(200)).body as RequestView;
    expect(limpo.payment).toBeNull();
    await pagar(um.id, { receipt: 'DESF001' }).expect(201);
  });
});

describe('Fila de pedidos para o atendente (PET-275)', () => {
  let attendant: AuthResponse;
  beforeAll(async () => {
    const token = (
      await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role: 'atendente' }).expect(201)
    ).body.token as string;
    attendant = (
      await ctx
        .http()
        .post('/v1/auth/invites/accept')
        .send({ token, name: 'Carla', email: uniqueEmail('atendente'), password: PASSWORD })
        .expect(201)
    ).body as AuthResponse;
  });
  const asAttendant = (path: string, body: Record<string, unknown> = {}) =>
    ctx.http().post(`/v1/creche/pedidos/${path}`).set(...bearer(attendant)).send(body);
  const VALORES = /"(total|unit|amount|payment)"/;

  it('vê os 3 pedidos sem nenhum valor; o dono vê os valores', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const b = await tutor('Carlos Lima', 'Bob');
    const c = await tutor('Rita Dias', 'Mel');
    const diaria = (await send(a.token, { petId: a.petId, kind: 'creche', startDay: D(20), days: [D(20)] }).expect(201)).body as RequestView;
    const pernoite = (await send(b.token, { petId: b.petId, kind: 'hotel', startDay: D(22), endDay: D(24) }).expect(201)).body as RequestView;
    const van = (await send(c.token, { petId: c.petId, kind: 'hotel', startDay: D(36), endDay: D(38), transportId, ida: true }).expect(201)).body as RequestView;
    const ids = [diaria.id, pernoite.id, van.id];

    const res = await ctx.http().get('/v1/creche/pedidos').set(...bearer(attendant)).expect(200);
    const q = res.body as Queue;
    expect(ids.every((id) => q.pending.some((p) => p.id === id))).toBe(true);
    for (const p of q.pending) {
      expect(JSON.stringify(p)).not.toMatch(VALORES);
      expect(p.lines.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(q)).not.toMatch(VALORES);
    const dono = (await queue()).pending.find((p) => p.id === diaria.id)!;
    expect(dono.total).toBe(8000);
    expect(dono.lines[0]!.total).toBe(8000);

    // Aceita a diária com vaga livre; a resposta também vem sem valores.
    const ok = await asAttendant(`${diaria.id}/confirmar`).expect(201);
    expect(ok.body.status).toBe('confirmada');
    expect(JSON.stringify(ok.body)).not.toMatch(VALORES);
  });

  it('recusa exige motivo (0 recusados sem ele) e o tutor recebe o motivo', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const p = (await send(a.token, { petId: a.petId, kind: 'creche', startDay: D(28), days: [D(28)] }).expect(201)).body as RequestView;
    await asAttendant(`${p.id}/recusar`, { reason: '   ' }).expect(400);
    await asAttendant(`${p.id}/recusar`, {}).expect(400);
    expect((await queue()).pending.some((x) => x.id === p.id)).toBe(true);
    expect((await queue()).recent.filter((x) => x.id === p.id)).toHaveLength(0);
    const no = await asAttendant(`${p.id}/recusar`, { reason: 'sem vaga' }).expect(201);
    expect(no.body).toMatchObject({ status: 'recusada', refuseReason: 'sem vaga' });
    expect(JSON.stringify(no.body)).not.toMatch(VALORES);
    const mine = (await ctx.http().get('/v1/tutor/reservas/pedidos').set(T(a.token)).expect(200)).body as TutorRequests;
    expect(mine.requests.find((r) => r.id === p.id)).toMatchObject({ status: 'recusada', refuseReason: 'sem vaga' });
  });

  it('vaga que passou a 0 não é aceita, e atendente não encaixa nem muda o limite', async () => {
    const a = await tutor('Ana Souza', 'Thor');
    const b = await tutor('Carlos Lima', 'Bob');
    const day = D(30);
    const p1 = (await send(a.token, { petId: a.petId, kind: 'creche', startDay: day, days: [day] }).expect(201)).body as RequestView;
    const p2 = (await send(b.token, { petId: b.petId, kind: 'creche', startDay: day, days: [day] }).expect(201)).body as RequestView;
    await act(p1.id, 'confirmar').expect(201);
    await asAttendant(`${p2.id}/confirmar`).expect(409);
    await asAttendant(`${p2.id}/confirmar`, { overbook: true }).expect(403);
    const item = (await ctx.http().get('/v1/creche/pedidos').set(...bearer(attendant)).expect(200)).body as Queue;
    const it2 = item.pending.find((x) => x.id === p2.id)!;
    expect(it2).toMatchObject({ status: 'pendente', fits: false });
    expect(it2.checks[0]!.tone).toBe('danger');
    await ctx.http().patch('/v1/account/rules').set(...bearer(attendant)).send({ overbookPercent: 120 }).expect(403);
    await ctx.http().patch('/v1/account/rules').set(...bearer(owner)).send({ overbookPercent: 110 }).expect(200);
  });
});

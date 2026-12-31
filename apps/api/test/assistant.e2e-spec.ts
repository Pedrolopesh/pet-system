import {
  ASSISTANT_ERROR_TEXT,
  ASSISTANT_LIMIT_TEXT,
  ASSISTANT_LIMITS,
  type AssistantThread,
  type AuthResponse,
  ERROR_CODES,
  type TutorMe,
  type TutorSession,
} from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, NOW, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;
let groomer: string;
let bath: string;

const PHONE = '48988887777';
const TOMORROW = '2026-11-11';

async function shopWithBooking(): Promise<{ session: AuthResponse; slug: string }> {
  const session = await signup(ctx);
  const s = `ia-${Math.random().toString(36).slice(2, 10)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(session))
    .send({ slug: s, bookingEnabled: true })
    .expect(200);
  return { session, slug: s };
}

/** Entra no portal como tutor já cadastrado na loja (cliente criado pelo balcão). */
async function tutorToken(shopSlug: string, shopOwner: AuthResponse, email: string, petName = 'Thor') {
  const created = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(shopOwner))
    .send({ name: 'Ana Tutora', email, phone: PHONE, pets: [{ name: petName, species: 'cao' }] })
    .expect(201);
  await ctx.http().post(`/v1/public/shops/${shopSlug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const session = (
    await ctx.http().post(`/v1/public/shops/${shopSlug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  return { token: session.token, client: created.body as { id: string; pets: { id: string }[] } };
}

const ask = (token: string, body: unknown) =>
  ctx.http().post('/v1/tutor/assistant/messages').set('Authorization', `Bearer ${token}`).send(body as object);
const thread = (token: string) =>
  ctx.http().get('/v1/tutor/assistant').set('Authorization', `Bearer ${token}`);
const me = async (token: string) =>
  (await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${token}`).expect(200)).body as TutorMe;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `ia-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  groomer = (
    await ctx.http().post('/v1/employees').set(...bearer(owner)).send({ name: 'Caio', role: 'banho' }).expect(201)
  ).body.id;
  bath = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        name: 'Banho',
        category: 'servico',
        price: 5000,
        cost: 1000,
        stock: null,
        durationMinutes: 60,
        onlineBooking: true,
        performerRole: 'banho',
      })
      .expect(201)
  ).body.id;
});
beforeEach(() => {
  ctx.clock.set(NOW);
  ctx.assistant.answer = 'Resposta do agente.';
  ctx.assistant.inputs.length = 0;
});
afterAll(async () => ctx.app.close());

describe('atendimento com agente de IA do tutor (PET-36)', () => {
  it('sem login a rota responde 401', async () => {
    await ctx.http().get('/v1/tutor/assistant').expect(401);
    await ctx.http().post('/v1/tutor/assistant/messages').send({ body: 'oi' }).expect(401);
    // Token da loja (equipe) não vale no portal.
    await ctx.http().post('/v1/tutor/assistant/messages').set(...bearer(owner)).send({ body: 'oi' }).expect(401);
    expect(ctx.assistant.inputs).toHaveLength(0);
  });

  it('mensagem vazia ou com mais de 1000 caracteres responde 400, sem chamar o provedor', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    await ask(token, { body: '   ' }).expect(400);
    await ask(token, {}).expect(400);
    await ask(token, { body: 'a'.repeat(1001) }).expect(400);
    await ask(token, { body: 'a'.repeat(1000) }).expect(200);
    expect(ctx.assistant.inputs).toHaveLength(1);
  });

  it('responde com os dados do tutor, sem e-mail nem telefone no que vai ao provedor', async () => {
    const email = uniqueEmail('tutor');
    const { token, client } = await tutorToken(slug, owner, email);
    const petId = client.pets[0]!.id;
    await ctx.prisma.vaccination.create({
      data: {
        shopId: (await ctx.prisma.client.findUniqueOrThrow({ where: { id: client.id } })).shopId,
        petId,
        vaccine: 'Antirrábica',
        appliedAt: new Date('2026-01-10'),
        nextDoseAt: new Date('2026-12-20'),
      },
    });
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({ clientId: client.id, petId, serviceId: bath, employeeId: groomer, startsAt: `${TOMORROW}T09:00:00-03:00` })
      .expect(201);

    ctx.assistant.answer = 'A Antirrábica do Thor vence em 20/12/2026 e o próximo banho é amanhã às 09:00.';
    const res = await ask(token, { body: 'Quando vence a vacina do Thor e qual meu próximo horário?' }).expect(200);
    const t = res.body as AssistantThread;
    expect(t.messages.map((m) => m.role)).toEqual(['tutor', 'assistente']);
    expect(t.messages[1]!.body).toContain('Antirrábica');

    const sent = JSON.stringify(ctx.assistant.inputs[0]);
    expect(sent).toContain('Antirrábica');
    expect(sent).toContain('20/12/2026');
    expect(sent).toContain('Thor');
    expect(sent).toContain('Banho');
    expect(sent).not.toContain(email);
    expect(sent).not.toContain(PHONE);
    expect(sent).not.toContain('Ana Tutora');
  });

  it('a segunda pergunta curta leva o histórico guardado ao provedor', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    ctx.assistant.answer = 'Seu próximo banho é amanhã.';
    await ask(token, { body: 'Qual o próximo banho do Thor?' }).expect(200);
    ctx.assistant.answer = 'A próxima é na sexta.';
    const res = await ask(token, { body: 'e a próxima?' }).expect(200);
    const second = ctx.assistant.inputs[1]!;
    expect(second.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Qual o próximo banho do Thor?'],
      ['assistant', 'Seu próximo banho é amanhã.'],
      ['user', 'e a próxima?'],
    ]);
    expect((res.body as AssistantThread).messages).toHaveLength(4);
    expect(((await thread(token).expect(200)).body as AssistantThread).messages).toHaveLength(4);
  });

  it('o prompt manda só responder dúvidas e não oferece ferramenta para mudar nada', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    await ask(token, { body: 'cancela meu banho' }).expect(200);
    const input = ctx.assistant.inputs[0]!;
    expect(input.system).toContain('Você não agenda, não cancela e não edita nada');
    expect(Object.keys(input).sort()).toEqual(['messages', 'system']);
  });

  it('perguntar não muda agendamentos nem pets', async () => {
    const { token, client } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({
        clientId: client.id,
        petId: client.pets[0]!.id,
        serviceId: bath,
        employeeId: groomer,
        startsAt: `${TOMORROW}T10:00:00-03:00`,
      })
      .expect(201);
    const before = await me(token);
    await ask(token, { body: 'cancela o banho e troca o nome do pet para Rex' }).expect(200);
    const after = await me(token);
    expect(after.upcoming.map((a) => [a.id, a.startsAt, a.status])).toEqual(
      before.upcoming.map((a) => [a.id, a.startsAt, a.status]),
    );
    expect(after.upcoming.length).toBeGreaterThan(0);
    expect(after.pets.map((p) => p.name)).toEqual(before.pets.map((p) => p.name));
  });

  it('provedor fora do ar: erro amigável (503) e o histórico anterior continua intacto', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    await ask(token, { body: 'primeira' }).expect(200);
    const before = (await thread(token).expect(200)).body as AssistantThread;
    ctx.assistant.answer = new Error('provedor caiu');
    const res = await ask(token, { body: 'segunda' }).expect(503);
    expect(res.body.code).toBe(ERROR_CODES.ASSISTANT_UNAVAILABLE);
    expect(res.body.message).toBe(ASSISTANT_ERROR_TEXT);
    expect(((await thread(token).expect(200)).body as AssistantThread).messages).toEqual(before.messages);
  });

  it('o histórico é por loja e por tutor: outro tutor e outra loja não veem a conversa', async () => {
    const mine = await tutorToken(slug, owner, uniqueEmail('tutor'));
    await ask(mine.token, { body: 'conversa privada' }).expect(200);

    const sameShopOther = await tutorToken(slug, owner, uniqueEmail('tutor'), 'Mel');
    expect(((await thread(sameShopOther.token).expect(200)).body as AssistantThread).messages).toEqual([]);

    // Mesmo e-mail em outra loja: conversa separada, com os dados da outra loja.
    const email = uniqueEmail('tutor');
    const first = await tutorToken(slug, owner, email);
    await ask(first.token, { body: 'na loja A' }).expect(200);
    const other = await shopWithBooking();
    const second = await tutorToken(other.slug, other.session, email, 'Luna');
    expect(((await thread(second.token).expect(200)).body as AssistantThread).messages).toEqual([]);
    await ask(second.token, { body: 'na loja B' }).expect(200);
    const sent = JSON.stringify(ctx.assistant.inputs.at(-1));
    expect(sent).toContain('Luna');
    expect(sent).not.toContain('Thor');
    expect(sent).not.toContain('na loja A');
    // O token da loja B não alcança a conversa da loja A.
    const rowsA = await ctx.prisma.assistantMessage.count({ where: { clientId: first.client.id } });
    expect(rowsA).toBe(2);
    expect(((await thread(first.token).expect(200)).body as AssistantThread).messages).toHaveLength(2);
  });

  it('teto por minuto: a 4ª pergunta recebe 429, o provedor não é chamado e o histórico fica', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    for (let i = 0; i < ASSISTANT_LIMITS.perMinute; i++) await ask(token, { body: `pergunta ${i}` }).expect(200);
    const res = await ask(token, { body: 'mais uma' }).expect(429);
    expect(res.body.code).toBe(ERROR_CODES.RATE_LIMITED);
    expect(res.body.message).toBe(ASSISTANT_LIMIT_TEXT.minute);
    expect(ctx.assistant.inputs).toHaveLength(ASSISTANT_LIMITS.perMinute);
    expect(((await thread(token).expect(200)).body as AssistantThread).messages).toHaveLength(6);
    // Passado o minuto, volta a responder.
    ctx.clock.set(new Date(new Date(NOW).getTime() + 61_000).toISOString());
    await ask(token, { body: 'agora vai' }).expect(200);
  });

  it('teto por dia: acima de 40 perguntas no dia recebe 429 até o dia seguinte', async () => {
    const { token, client } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    const shopId = (await ctx.prisma.client.findUniqueOrThrow({ where: { id: client.id } })).shopId;
    const earlier = new Date(new Date(NOW).getTime() - 3 * 3_600_000);
    await ctx.prisma.assistantMessage.createMany({
      data: Array.from({ length: ASSISTANT_LIMITS.perDay }, () => ({
        shopId,
        clientId: client.id,
        role: 'tutor' as const,
        body: 'antiga',
        createdAt: earlier,
      })),
    });
    const res = await ask(token, { body: 'e agora?' }).expect(429);
    expect(res.body.message).toBe(ASSISTANT_LIMIT_TEXT.day);
    expect(ctx.assistant.inputs).toHaveLength(0);
    ctx.clock.set('2026-11-11T15:00:00Z');
    await ask(token, { body: 'dia seguinte' }).expect(200);
  });

  it('perguntas em paralelo do mesmo tutor: só uma chama o provedor, a outra recebe 429', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    let release!: () => void;
    ctx.assistant.gate = new Promise<void>((resolve) => (release = resolve));
    const first = ask(token, { body: 'primeira' }).then((r) => r);
    while (ctx.assistant.inputs.length === 0) await new Promise((r) => setTimeout(r, 10));
    const second = await ask(token, { body: 'segunda' }).expect(429);
    expect(second.body.message).toBe(ASSISTANT_LIMIT_TEXT.busy);
    release();
    ctx.assistant.gate = null;
    expect((await first).status).toBe(200);
    expect(ctx.assistant.inputs).toHaveLength(1);
  });

  it('teto por IP na rota de pergunta: acima do limite responde 429 sem chamar o provedor', async () => {
    const { token } = await tutorToken(slug, owner, uniqueEmail('tutor'));
    await ask(token, { body: 'uma' }).expect(200);
    process.env.ASSISTANT_THROTTLE_LIMIT = '1';
    try {
      await ask(token, { body: 'duas' }).expect(429);
    } finally {
      process.env.ASSISTANT_THROTTLE_LIMIT = '100000';
    }
    expect(ctx.assistant.inputs).toHaveLength(1);
  });

  it('a equipe não tem rota para o histórico do tutor', async () => {
    await ctx.http().get('/v1/tutor/assistant').set(...bearer(owner)).expect(401);
    await ctx.http().get('/v1/assistant').set(...bearer(owner)).expect(404);
  });
});

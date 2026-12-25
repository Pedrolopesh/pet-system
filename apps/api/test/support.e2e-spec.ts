import {
  AGENT_REPLY_LIMITS,
  type AuthResponse,
  ERROR_CODES,
  SUPPORT_ACK_TEXT,
  type SupportConversation as PanelConversation,
  type SupportThread,
  type TutorConversation,
  type TutorSession,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

// O adaptador de modelo lê a URL e a chave do ambiente; nos testes o SupportAgent é trocado pelo
// fake, então nenhum chamado sai daqui. Sem as duas, o service pula o agente (teste próprio).
process.env.SUPPORT_AGENT_API_URL = 'http://127.0.0.1:9/provedor'; // scan-allow: fake
process.env.SUPPORT_AGENT_API_KEY = 'chave-falsa-de-teste'; // scan-allow: fake

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;
let diaria = '';

/** Pede o código do portal e devolve a sessão do tutor (e-mail novo entra sem cadastro). */
async function portalLogin(targetSlug = slug, email = uniqueEmail('tutor')) {
  await ctx.http().post(`/v1/public/shops/${targetSlug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const session = (
    await ctx.http().post(`/v1/public/shops/${targetSlug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  return { token: session.token, email };
}

const ask = (token: string, body: string) =>
  ctx.http()
    .post('/v1/tutor/support/messages')
    .set('Authorization', `Bearer ${token}`)
    .send({ body })
    .expect(200);

const panelList = async (session: AuthResponse): Promise<PanelConversation[]> =>
  (
    await ctx.http().get('/v1/support/conversations').set(...bearer(session)).expect(200)
  ).body as PanelConversation[];

/** Loja nova com slug próprio; a signup vem com agendamento online desligado. */
async function shopWith(slugName: string) {
  const session = await signup(ctx);
  await ctx.http().patch('/v1/account/booking').set(...bearer(session)).send({ slug: slugName }).expect(200);
  return session;
}

describe('atendimento "fale com a creche" (PET-14)', () => {
  beforeAll(async () => {
    ctx = await createTestApp();
    owner = await signup(ctx);
    slug = `creche-${Date.now().toString(36)}`;
    // Agendamento online desligado (padrão da signup): a aba de atendimento tem que abrir igual.
    await ctx.http().patch('/v1/account/booking').set(...bearer(owner)).send({ slug }).expect(200);
    diaria = (
      await ctx
        .http()
        .post('/v1/products')
        .set(...bearer(owner))
        .send({
          name: 'Diária de Creche',
          category: 'servico',
          price: 8000,
          cost: 2500,
          stock: null,
          durationMinutes: 540,
        })
        .expect(201)
    ).body.id;
  });
  afterAll(async () => ctx.app.close());

  it('o agente responde com o preço do cadastro, lido na hora do envio', async () => {
    ctx.agent.answer = (input) => input.facts.find((f) => f.startsWith('Diária de Creche')) ?? null;
    const { token } = await portalLogin();
    const first = (await ask(token, 'quanto custa a diária?')).body as TutorConversation;
    expect(first.messages.at(-1)).toMatchObject({ sender: 'agente' });
    expect(first.messages.at(-1)!.body).toContain('R$ 80,00');
    // A mensagem respondida pelo agente sai da fila do gestor.
    expect(first.messages.find((m) => m.sender === 'tutor')!.needsReply).toBe(false);
    // Preços lidos na hora: mudou o cadastro, a resposta sai com o valor novo (sem cache).
    await ctx
      .http()
      .patch(`/v1/products/${diaria}`)
      .set(...bearer(owner))
      .send({ price: 9000 })
      .expect(200);
    const second = (await ask(token, 'e agora?')).body as TutorConversation;
    expect(second.messages.at(-1)!.body).toContain('R$ 90,00');
  });

  it('dúvida fora do cadastro: acuse fixo, fila do dono e pendente que some ao responder', async () => {
    ctx.agent.answer = null; // o modelo não responde dúvida de vaga: devolve null
    const { token } = await portalLogin();
    const sent = (await ask(token, 'tem vaga dia 20/01?')).body as TutorConversation;
    const tutorMsg = sent.messages.find((m) => m.body.includes('vaga dia 20/01'))!;
    expect(tutorMsg.needsReply).toBe(true);
    expect(sent.messages.at(-1)).toMatchObject({ sender: 'agente', body: SUPPORT_ACK_TEXT });

    // O pendente aparece na fila do dono.
    const list = await panelList(owner);
    expect(list.some((c) => c.pending > 0)).toBe(true);
    const mine = list.find((c) => c.pending > 0)!;

    const replied = (
      await ctx.http()
        .post(`/v1/support/conversations/${mine.id}/reply`)
        .set(...bearer(owner))
        .send({ body: 'Temos vaga sim, pode trazer seu pet!' })
        .expect(200)
    ).body as SupportThread;
    expect(replied.messages.at(-1)).toMatchObject({ sender: 'creche' });
    expect(replied.pending).toBe(0);
    expect((await panelList(owner)).find((c) => c.id === mine.id)?.pending).toBe(0);
  });

  it('a conversa fica presa à loja: a outra creche não vê nem responde', async () => {
    const otherSlug = `outra-${Date.now().toString(36)}`;
    const other = await shopWith(otherSlug);
    const otherList = await panelList(other);
    const ownerList = await panelList(owner);
    expect(otherList.map((c) => c.id)).toEqual([]);
    // Conversa da loja A não sai na loja B, nem por ID.
    await ctx
      .http()
      .get(`/v1/support/conversations/${ownerList[0]!.id}`)
      .set(...bearer(other))
      .expect(404);
  });

  it('teto por tutor: 5 respondidas no dia, a 6ª recebe acuse sem chamar o modelo', async () => {
    const s = `teto-${Date.now().toString(36)}`;
    await shopWith(s);
    ctx.agent.answer = 'Resposta do modelo.';
    ctx.agent.inputs.length = 0;
    const { token } = await portalLogin(s);
    for (let i = 0; i < AGENT_REPLY_LIMITS.perTutorPerDay; i++) {
      const res = (await ask(token, `mensagem ${i + 1}`)).body as TutorConversation;
      expect(res.messages.at(-1)!.body).toBe('Resposta do modelo.');
    }
    expect(ctx.agent.inputs).toHaveLength(AGENT_REPLY_LIMITS.perTutorPerDay);
    // A 6ª mensagem do dia: acuse fixo e fila, sem chamada ao modelo.
    const sixth = (await ask(token, 'mensagem 6')).body as TutorConversation;
    expect(sixth.messages.at(-1)).toMatchObject({ sender: 'agente', body: SUPPORT_ACK_TEXT });
    expect(sixth.messages.filter((m) => m.sender === 'tutor' && m.needsReply)).toHaveLength(1);
    expect(ctx.agent.inputs).toHaveLength(AGENT_REPLY_LIMITS.perTutorPerDay);
  });

  it('teto por creche: 60 respondidas no dia; depois disso, acuse sem chamar o modelo', async () => {
    const s = `creche-teto-${Date.now().toString(36)}`;
    await shopWith(s);
    ctx.agent.answer = 'Resposta do modelo.';
    ctx.agent.inputs.length = 0;
    // 12 tutores × 5 mensagens = o teto da creche; o 13º tutor já cai no acuse.
    for (let t = 1; t <= 12; t++) {
      const { token } = await portalLogin(s);
      for (let i = 0; i < AGENT_REPLY_LIMITS.perTutorPerDay; i++) {
        await ask(token, `oi ${t}-${i}`);
      }
    }
    expect(ctx.agent.inputs).toHaveLength(AGENT_REPLY_LIMITS.perShopPerDay);
    const { token } = await portalLogin(s);
    const last = (await ask(token, 'oi 13-0')).body as TutorConversation;
    expect(last.messages.at(-1)).toMatchObject({ body: SUPPORT_ACK_TEXT });
    expect(ctx.agent.inputs).toHaveLength(AGENT_REPLY_LIMITS.perShopPerDay);
  });

  it('sem chave de modelo o agente é pulado: acuse e fila, nenhuma chamada', async () => {
    const url = process.env.SUPPORT_AGENT_API_URL;
    const key = process.env.SUPPORT_AGENT_API_KEY;
    delete process.env.SUPPORT_AGENT_API_URL;
    delete process.env.SUPPORT_AGENT_API_KEY;
    const semChave = await createTestApp();
    try {
      const dono = await signup(semChave);
      const s = `sem-chave-${Date.now().toString(36)}`;
      await semChave
        .http()
        .patch('/v1/account/booking')
        .set(...bearer(dono))
        .send({ slug: s })
        .expect(200);
      await semChave.http().post(`/v1/public/shops/${s}/code`).send({ email: uniqueEmail('t') }).expect(202);
      const email = semChave.mailer.sent.at(-1)!.to;
      const code = semChave.mailer.lastCode(email)!;
      const session = (
        await semChave
          .http()
          .post(`/v1/public/shops/${s}/verify`)
          .send({ email, code })
          .expect(200)
      ).body as TutorSession;
      const conv = (
        await semChave
          .http()
          .post('/v1/tutor/support/messages')
          .set('Authorization', `Bearer ${session.token}`)
          .send({ body: 'quanto custa?' })
          .expect(200)
      ).body as TutorConversation;
      expect(conv.messages.at(-1)).toMatchObject({ sender: 'agente', body: SUPPORT_ACK_TEXT });
      expect(semChave.agent.inputs).toHaveLength(0);
      const list = (
        await semChave.http().get('/v1/support/conversations').set(...bearer(dono)).expect(200)
      ).body as PanelConversation[];
      expect(list.some((c) => c.pending > 0)).toBe(true);
    } finally {
      await semChave.app.close();
      process.env.SUPPORT_AGENT_API_URL = url;
      process.env.SUPPORT_AGENT_API_KEY = key;
    }
  });

  it('painel é só de dono e gerente; tutor sem login recebe 401', async () => {
    // 401: sem token ou com token inválido, no portal.
    await ctx.http().get('/v1/tutor/support').expect(401);
    await ctx.http().post('/v1/tutor/support/messages').send({ body: 'alô' }).expect(401);
    await ctx.http().get('/v1/tutor/support').set('Authorization', 'Bearer invalido').expect(401);

    // Atendente: 403 em ler e responder.
    const link = (
      await ctx
        .http()
        .post('/v1/account/invites')
        .set(...bearer(owner))
        .send({ role: 'atendente' })
        .expect(201)
    ).body as { token: string };
    const staff = (
      await ctx
        .http()
        .post('/v1/auth/invites/accept')
        .send({ token: link.token, name: 'Atendente', email: uniqueEmail('staff'), password: PASSWORD })
        .expect(201)
    ).body as AuthResponse;
    await ctx.http().get('/v1/support/conversations').set(...bearer(staff)).expect(403);
    const ownerList = await panelList(owner);
    await ctx
      .http()
      .get(`/v1/support/conversations/${ownerList[0]!.id}`)
      .set(...bearer(staff))
      .expect(403);
    await ctx
      .http()
      .post(`/v1/support/conversations/${ownerList[0]!.id}/reply`)
      .set(...bearer(staff))
      .send({ body: 'oi' })
      .expect(403);
    // Gerente: pode, seguindo a mesma permissão do dono (manageShop).
    const managerLink = (
      await ctx
        .http()
        .post('/v1/account/invites')
        .set(...bearer(owner))
        .send({ role: 'gerente' })
        .expect(201)
    ).body as { token: string };
    const manager = (
      await ctx
        .http()
        .post('/v1/auth/invites/accept')
        .send({ token: managerLink.token, name: 'Gerente', email: uniqueEmail('ger'), password: PASSWORD })
        .expect(201)
    ).body as AuthResponse;
    await ctx.http().get('/v1/support/conversations').set(...bearer(manager)).expect(200);
  });

  it('apagar o tutor com conversa exige confirmação; a conversa apaga junto', async () => {
    const email = uniqueEmail('confirma');
    const client = (
      await ctx
        .http()
        .post('/v1/clients')
        .set(...bearer(owner))
        .send({ name: 'Tutor Confirma', phone: '48988880000', email })
        .expect(201)
    ).body;
    const { token } = await portalLogin(slug, email);
    const conv = (await ask(token, 'podem receber meu pet?')).body as TutorConversation;
    expect(conv.id).not.toBe('');

    // A contagem que a tela mostra ao abrir a confirmação.
    const count = await ctx
      .http()
      .get(`/v1/clients/${client.id}/support-count`)
      .set(...bearer(owner))
      .expect(200);
    expect(count.body).toEqual({ conversations: 1 });

    // Sem confirmação: 409 com a contagem (o painel mostra e exige a confirmação).
    const blocked = await ctx.http().delete(`/v1/clients/${client.id}`).set(...bearer(owner)).expect(409);
    expect(blocked.body.code).toBe(ERROR_CODES.CONFIRM_REQUIRED);
    expect(blocked.body.details).toMatchObject({ conversations: 1 });

    // Com confirmação: apaga a conta e as conversas junto (cascade).
    await ctx.http().delete(`/v1/clients/${client.id}?confirm=true`).set(...bearer(owner)).expect(204);
    await ctx.http().get(`/v1/clients/${client.id}`).set(...bearer(owner)).expect(404);
    // O tutor antigo perde o portal: a conta (e a conversa) foi apagada.
    await ctx.http().get('/v1/tutor/support').set('Authorization', `Bearer ${token}`).expect(401);
    expect((await panelList(owner)).some((c) => c.clientName === 'Tutor Confirma')).toBe(false);
  });

  it('na demo o fluxo funciona, o painel vê e a restauração das 4h limpa', async () => {
    // A demo guarda o que uma execução anterior deixou (a última mensagem do teste fica gravada): parte do zero.
    const { DemoService: Demo } = await import('../src/modules/demo/demo.service.js');
    await ctx.app.get(Demo).reset();
    const demo = (await ctx.http().post('/v1/auth/demo').expect(200)).body as AuthResponse;
    // A demo entra com uma conversa já respondida pelo agente e outra na fila do gestor.
    const seeded = await panelList(demo);
    expect(seeded.length).toBeGreaterThanOrEqual(2);
    expect(seeded.some((c) => c.pending > 0)).toBe(true);
    const answered = seeded.find((c) => c.lastMessage?.sender === 'agente' && c.lastMessage.body.includes('R$'))!;
    const thread = (
      await ctx.http().get(`/v1/support/conversations/${answered.id}`).set(...bearer(demo)).expect(200)
    ).body as SupportThread;
    expect(thread.messages.some((m) => m.sender === 'agente' && m.body.includes('R$'))).toBe(true);

    // O tutor da demo (portal) conversa e a conversa cresce no painel da demo.
    const tutor = (await ctx.http().post('/v1/public/shops/patas-e-cia/demo').expect(200)).body as TutorSession;
    const before = (
      await ctx.http().get('/v1/tutor/support').set('Authorization', `Bearer ${tutor.token}`).expect(200)
    ).body as TutorConversation;
    expect(before.messages.length).toBeGreaterThanOrEqual(2);
    ctx.agent.answer = 'Resposta do modelo.';
    const conv = (
      await ctx
        .http()
        .post('/v1/tutor/support/messages')
        .set('Authorization', `Bearer ${tutor.token}`)
        .send({ body: 'até que horas vocês ficam?' })
        .expect(200)
    ).body as TutorConversation;
    expect(conv.messages.length).toBe(before.messages.length + 2);

    // Restauração das 4h: as conversas da demo somem e voltam só as de exemplo.
    const { DemoService } = await import('../src/modules/demo/demo.service.js');
    await ctx.app.get(DemoService).reset();
    const after = await panelList(demo);
    expect(after).toHaveLength(2);
    // O token do tutor da demo era de uma conta que a restauração recriou: o novo login funciona.
    await ctx.http().get('/v1/tutor/support').set('Authorization', `Bearer ${tutor.token}`).expect(401);
    const novo = (
      await ctx.http().post('/v1/public/shops/patas-e-cia/demo').expect(200)
    ).body as TutorSession;
    const deNuevo = (
      await ctx
        .http()
        .post('/v1/tutor/support/messages')
        .set('Authorization', `Bearer ${novo.token}`)
        .send({ body: 'de novo, até que horas?' })
        .expect(200)
    ).body as TutorConversation;
    expect(deNuevo.messages.at(-1)!.body).toBe('Resposta do modelo.');
  });
});
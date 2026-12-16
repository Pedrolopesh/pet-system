import { randomUUID } from 'node:crypto';

import {
  type AuthResponse,
  ERROR_CODES,
  type NotificationList,
  type TutorEmailReceived,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppError } from '../src/common/app-error.js';
import { Mailer } from '../src/common/mailer.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { NotificationOutboxService } from '../src/modules/notifications/outbox.service.js';
import {
  bearer,
  createTestApp,
  type Ctx,
  NOW,
  PASSWORD,
  signup,
  uniqueEmail,
} from './helpers.js';

/** Mailer que sempre falha (simula o provedor fora do ar) e guarda a última mensagem. */
class FailingMailer extends Mailer {
  calls = 0;
  last: { to: string; subject: string; text: string } | undefined;
  send(message: { to: string; subject: string; text: string }): Promise<void> {
    this.calls += 1;
    this.last = message;
    return Promise.reject(new Error('provedor fora do ar'));
  }
}

const daysAgo = (days: number): string =>
  new Date(new Date(NOW).getTime() - days * 86_400_000).toISOString();

const emailPayload = (shopId: string, clientId: string | null, subject: string): TutorEmailReceived => ({
  shopId,
  ...(clientId ? { clientId } : {}),
  from: uniqueEmail('tutor'),
  subject,
  receivedAt: new Date().toISOString(),
});

let ctx: Ctx;
let failing: Ctx;
let failingMailer: FailingMailer;
let owner: AuthResponse;
let manager: AuthResponse;
let attendant: AuthResponse;
let otherShopOwner: AuthResponse;

beforeAll(async () => {
  ctx = await createTestApp();
  failingMailer = new FailingMailer();
  failing = await createTestApp({ mailer: failingMailer });
  owner = await signup(ctx);
  otherShopOwner = await signup(ctx);
  const invite = async (role: 'gerente' | 'atendente', session: AuthResponse, name: string) =>
    (
      await ctx
        .http()
        .post('/v1/auth/invites/accept')
        .send({
          token: (
            await ctx.http().post('/v1/account/invites').set(...bearer(session)).send({ role }).expect(201)
          ).body.token,
          name,
          email: uniqueEmail(name),
          password: PASSWORD,
        }) // scan-allow: fake
        .expect(201)
    ).body as AuthResponse;
  manager = await invite('gerente', owner, 'Gerente');
  attendant = await invite('atendente', owner, 'Atendente');
});
afterAll(async () => {
  await ctx.app.close();
  await failing.app.close();
});

const svc = (): NotificationsService => ctx.app.get(NotificationsService);
const outbox = (): NotificationOutboxService => failing.app.get(NotificationOutboxService);
const list = (session: AuthResponse, query = '') =>
  ctx.http().get(`/v1/notifications${query}`).set(...bearer(session));

const newClient = async (session: AuthResponse): Promise<string> =>
  (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(session))
      .send({ name: 'Cliente', phone: '11999991234', email: uniqueEmail('cli'), pets: [] })
      .expect(201)
  ).body.id as string;

describe('Central de notificações da creche', () => {
  it('lista 3 abas; a do Instagram vem com o selo e zero chamadas de rede (fetch espionado)', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    const res = await list(owner).expect(200);
    const body = res.body as NotificationList;
    expect(body.tabs.map((t) => t.channel)).toEqual(['portal', 'email', 'instagram']);
    const instagram = body.tabs.find((t) => t.channel === 'instagram');
    expect(instagram?.badge).toBe('Aguardando aprovação da Meta');
    expect(body.tabs.every((t) => t.pending === 0)).toBe(true);
    // Nenhuma chamada de rede sai da central (a Meta nem existe na V1)
    expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('chamada do PET-14b com payload válido cria item pendente na aba de e-mails', async () => {
    const clientId = await newClient(owner);
    const item = await svc().recordTutorEmail(emailPayload(owner.shop.id, clientId, 'Dúvida sobre a diária'));
    expect(item).toMatchObject({ channel: 'email', status: 'pendente', subject: 'Dúvida sobre a diária' });
    const res = await list(owner).expect(200);
    const body = res.body as NotificationList;
    expect(body.items.some((i) => i.id === item.id)).toBe(true);
    expect(body.tabs.find((t) => t.channel === 'email')?.pending).toBe(1);
    expect(body.tabs.find((t) => t.channel === 'email')?.label).toBe('E-mails de tutores');
  });

  it('payload inválido é recusado com 400', async () => {
    const invalid = [
      { ...emailPayload(owner.shop.id, null, 'ok'), shopId: undefined },
      { ...emailPayload(owner.shop.id, null, 'ok'), from: 'sem-arroba' },
      { ...emailPayload(owner.shop.id, null, 'ok'), receivedAt: 'anteontem' },
    ];
    for (const payload of invalid) {
      const error = await svc().recordTutorEmail(payload).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).getStatus()).toBe(400);
      expect((error as AppError).code).toBe(ERROR_CODES.VALIDATION_ERROR);
    }
    const bad = await list(owner, '?channel=twitter').expect(400);
    expect(bad.body.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });

  it('respondendo no portal (evento "resposta enviada") o item some da pendência sem marcação manual', async () => {
    const clientId = await newClient(owner);
    const item = await svc().recordTutorEmail(emailPayload(owner.shop.id, clientId, 'Quer remarcar'));
    const before = (await list(owner).expect(200)).body as NotificationList;
    expect(before.items.some((i) => i.id === item.id)).toBe(true);
    const resolved = await svc().emitResponseSent({
      shopId: owner.shop.id,
      channel: 'email',
      clientId,
    });
    expect(resolved).toBe(1);
    const after = await list(owner).expect(200);
    expect((after.body as NotificationList).items.some((i) => i.id === item.id)).toBe(false);
    const stored = await ctx.prisma.notificationItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(stored.status).toBe('respondida');
    const events = await ctx.prisma.notificationEvent.findMany({
      where: { shopId: owner.shop.id, name: 'resposta enviada' },
    });
    expect(events.length).toBe(1);
  });

  it('marcação manual (dono e gerente) tira da pendência; atendente recebe 403', async () => {
    const item = await svc().recordTutorEmail(emailPayload(owner.shop.id, null, 'E-mail do gerente'));
    const marked = await ctx
      .http()
      .post(`/v1/notifications/${item.id}/answer`)
      .set(...bearer(manager))
      .expect(200);
    expect(marked.body.status).toBe('respondida');
    const after = await list(owner).expect(200);
    expect((after.body as NotificationList).items.some((i) => i.id === item.id)).toBe(false);
    // sem marcação manual o segundo item fica; o atendente não enxerga nada
    const second = await svc().recordTutorEmail(emailPayload(owner.shop.id, null, 'Fica pendente'));
    await ctx.http().post(`/v1/notifications/${second.id}/answer`).set(...bearer(attendant)).expect(403);
    await list(attendant).expect(403);
    await ctx.http().get('/v1/notifications/push-key').set(...bearer(attendant)).expect(403);
    const still = await list(owner).expect(200);
    expect((still.body as NotificationList).items.some((i) => i.id === second.id)).toBe(true);
  });

  it('dono e gerente veem só a própria loja: a segunda loja não aparece', async () => {
    await svc().recordTutorEmail(emailPayload(owner.shop.id, null, 'Da loja do dono'));
    await svc().recordTutorEmail(emailPayload(otherShopOwner.shop.id, null, 'Da outra loja'));
    const mine = (await list(owner).expect(200)).body as NotificationList;
    const theirs = (await list(otherShopOwner).expect(200)).body as NotificationList;
    expect(mine.items.map((i) => i.subject)).toContain('Da loja do dono');
    expect(mine.items.map((i) => i.subject)).not.toContain('Da outra loja');
    expect(theirs.items.map((i) => i.subject)).toContain('Da outra loja');
    expect(theirs.items.map((i) => i.subject)).not.toContain('Da loja do dono');
    await ctx
      .http()
      .post(`/v1/notifications/${mine.items[0]?.id}/answer`)
      .set(...bearer(otherShopOwner))
      .expect(404);
  });

  it('e-mail que falha entra no outbox, reenvia até 3 tentativas e na 4ª para com status de falha', async () => {
    const mailer = failingMailer;
    mailer.calls = 0;
    const to = uniqueEmail('tutor');
    await outbox().send(owner.shop.id, {
      to,
      subject: 'Aviso de Loja Teste',
      text: 'conteúdo do aviso',
    });
    // A primeira tentativa já falhou: o e-mail está no outbox (o log não leva dado pessoal)
    let row = await failing.prisma.notificationOutbox.findFirstOrThrow({ where: { to } });
    expect(mailer.calls).toBe(1);
    // Roda a rotina de reenvio mais do que o necessário: para em 3 tentativas no total
    for (let i = 0; i < 5; i += 1) await outbox().retryPending();
    row = await failing.prisma.notificationOutbox.findFirstOrThrow({ where: { to } });
    expect(row.attempts).toBe(3);
    expect(row.status).toBe('falhou');
    expect(mailer.calls).toBe(3);
    // Na 4ª (e em qualquer outra) não tenta mais
    const calls = mailer.calls;
    await outbox().retryPending();
    expect(mailer.calls).toBe(calls);
  });

  it('código de login do tutor que falhou fica só no outbox; nenhum item guarda corpo de e-mail de login', async () => {
    const mailer = failingMailer;
    const failingOwner = await signup(failing);
    const slug = `loja-${randomUUID().slice(0, 8)}`;
    await failing
      .http()
      .patch('/v1/account/booking')
      .set(...bearer(failingOwner))
      .send({ slug, bookingEnabled: true })
      .expect(200);
    const email = uniqueEmail('tutor');
    await failing.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
    // O envio falhou: a mensagem (com o código) fica no outbox para reenvio
    await vi.waitFor(async () => {
      const rows = await failing.prisma.notificationOutbox.findMany({ where: { to: email } });
      expect(rows.length).toBe(1);
    });
    const code = mailer.last?.text.match(/é (\d{6})\./)?.[1];
    expect(code).toMatch(/^\d{6}$/);
    // Roda a rotina de reenvio: mesmo reenviando, o código nunca entra na central
    await outbox().retryPending();
    await outbox().retryPending();
    const items = await failing.prisma.notificationItem.findMany();
    const events = await failing.prisma.notificationEvent.findMany();
    const dump = JSON.stringify({ items, events });
    expect(code).toBeTruthy();
    expect(dump).not.toContain(code as string);
    // Nenhum item nasceu para a loja do teste de falha
    expect(await failing.prisma.notificationItem.count({ where: { shopId: failingOwner.shop.id } })).toBe(0);
  });

  it('excluir um cliente com 5 itens pendentes apaga 100% dos itens dele', async () => {
    const clientId = await newClient(owner);
    for (let i = 0; i < 5; i += 1)
      await svc().recordTutorEmail(emailPayload(owner.shop.id, clientId, `Assunto ${i}`));
    expect(
      await ctx.prisma.notificationItem.count({ where: { shopId: owner.shop.id, clientId } }),
    ).toBe(5);
    await ctx
      .http()
      .delete(`/v1/clients/${clientId}`)
      .set(...bearer(owner))
      .expect(204);
    expect(await ctx.prisma.notificationItem.count({ where: { shopId: owner.shop.id, clientId } })).toBe(0);
  });

  it('retenção de 90 dias: item com 91 dias some após a limpeza; com 89 dias permanece', async () => {
    const old = await svc().recordTutorEmail({
      ...emailPayload(owner.shop.id, null, 'Velho demais'),
      receivedAt: daysAgo(91),
    });
    const recent = await svc().recordTutorEmail({
      ...emailPayload(owner.shop.id, null, 'Ainda dentro'),
      receivedAt: daysAgo(89),
    });
    const removed = await svc().purgeOlderThan();
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await ctx.prisma.notificationItem.count({ where: { id: old.id } })).toBe(0);
    expect(await ctx.prisma.notificationItem.count({ where: { id: recent.id } })).toBe(1);
  });

  it('push-key: sem chave VAPID a rota desliga com 503; com dono autenticado não vaza nada da Meta', async () => {
    const res = await ctx.http().get('/v1/notifications/push-key').set(...bearer(owner)).expect(503);
    expect(res.body.code).toBe(ERROR_CODES.PUSH_UNAVAILABLE);
  });
});
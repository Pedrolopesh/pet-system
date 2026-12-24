import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadEnv } from '../config/env.js';
import { NotificationOutboxService } from '../modules/notifications/outbox.service.js';
import { ResendMailer } from './mailer.js';

const env = loadEnv({
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32), // scan-allow: fake
  RESEND_API_KEY: 'chave-falsa', // scan-allow: fake
});
const mail = { to: 'ana@exemplo.com', subject: 's', text: 't' };

describe('ResendMailer com falha do provedor', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a falha de envio vai para a fila de reenvio', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('', { status: 500 }))),
    );
    const create = vi.fn(() => Promise.resolve({}));
    const outbox = new NotificationOutboxService(
      { notificationOutbox: { create } } as never,
      new ResendMailer(env),
      { now: () => new Date() },
    );
    await outbox.send('loja-a', mail);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ shopId: 'loja-a', to: mail.to, attempts: 1 }),
    });
  });

  it('falha de rede também rejeita', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('rede'))),
    );
    await expect(new ResendMailer(env).send(mail)).rejects.toThrow();
  });
});

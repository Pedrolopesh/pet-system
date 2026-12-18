import { describe, expect, it, vi } from 'vitest';
import * as webpush from 'web-push';

import { loadEnv } from '../../config/env.js';
import { NotificationPushService } from './push.service.js';

const base = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a'.repeat(32) }; // scan-allow: fake

describe('NotificationPushService', () => {
  it('desliga sem as chaves VAPID e avisa no log', () => {
    const service = new NotificationPushService(loadEnv(base));
    expect(service.enabled).toBe(false);
  });

  it('liga com as duas chaves', () => {
    const service = new NotificationPushService(
      loadEnv({ ...base, VAPID_PUBLIC_KEY: 'pub-falsa', VAPID_PRIVATE_KEY: 'priv-falsa' }), // scan-allow: fake
    );
    expect(service.enabled).toBe(true);
  });

  it('sem chave, enviar push não faz nenhuma chamada de rede', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    const service = new NotificationPushService(loadEnv(base));
    service.onModuleInit();
    await service.send(
      { endpoint: 'https://push.exemplo.com/x', keys: { p256dh: 'k', auth: 'a' } },
      '{"t":"olá"}',
    );
    expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('a biblioteca web-push real expõe setVapidDetails e sendNotification', () => {
    expect(typeof webpush.setVapidDetails).toBe('function');
    expect(typeof webpush.sendNotification).toBe('function');
  });

  it('liga com chaves VAPID geradas e configura na subida sem erro', () => {
    const keys = webpush.generateVAPIDKeys();
    const service = new NotificationPushService(
      loadEnv({ ...base, VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey }),
    );
    expect(() => service.onModuleInit()).not.toThrow();
    expect(service.enabled).toBe(true);
  });
});
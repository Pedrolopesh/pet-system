import { describe, expect, it } from 'vitest';

import { pushSubscribeSchema, pushUnsubscribeSchema } from './index.js';

describe('inscrição de push do tutor (PET-206)', () => {
  const ok = { endpoint: 'https://push.example.com/a', keys: { p256dh: 'k', auth: 'a' } };

  it('aceita expiração nula, ausente ou em ms', () => {
    expect(pushSubscribeSchema.safeParse(ok).success).toBe(true);
    expect(pushSubscribeSchema.safeParse({ ...ok, expirationTime: null }).success).toBe(true);
    expect(pushSubscribeSchema.safeParse({ ...ok, expirationTime: 1893456000000 }).success).toBe(true);
  });

  it('recusa endpoint inválido, chave vazia e cancelamento sem endpoint', () => {
    expect(pushSubscribeSchema.safeParse({ ...ok, endpoint: 'x' }).success).toBe(false);
    expect(pushSubscribeSchema.safeParse({ ...ok, keys: { p256dh: '', auth: 'a' } }).success).toBe(false);
    expect(pushUnsubscribeSchema.safeParse({}).success).toBe(false);
  });
});

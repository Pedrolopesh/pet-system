import { describe, expect, it } from 'vitest';

import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  NOTIFICATION_TABS,
  responseSentSchema,
  tutorEmailReceivedSchema,
} from './index.js';

const uuid = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';

describe('central de notificações', () => {
  it('tem três abas fixas e o selo da Meta só no Instagram', () => {
    expect(NOTIFICATION_CHANNELS).toEqual(['portal', 'email', 'instagram']);
    expect(Object.keys(NOTIFICATION_TABS)).toHaveLength(3);
    expect(NOTIFICATION_TABS.instagram.badge).toBe('Aguardando aprovação da Meta');
    expect(NOTIFICATION_TABS.portal.badge).toBeUndefined();
    expect(NOTIFICATION_TABS.email.badge).toBeUndefined();
  });

  it('o catálogo de eventos tem os dois nomes do card', () => {
    expect(NOTIFICATION_EVENTS.TUTOR_EMAIL_RECEIVED).toBe('e-mail recebido de tutor');
    expect(NOTIFICATION_EVENTS.RESPONSE_SENT).toBe('resposta enviada');
  });

  it('aceita o e-mail recebido de tutor e normaliza o remetente', () => {
    const ok = tutorEmailReceivedSchema.parse({
      shopId: uuid,
      from: 'Ana@Exemplo.com ',
      subject: 'Dúvida sobre a diária',
      receivedAt: '2026-12-16T10:00:00-03:00',
    });
    expect(ok.from).toBe('ana@exemplo.com');
    expect(ok.clientId).toBeUndefined();
  });

  it('recusa e-mail recebido de tutor sem shopId, sem assunto ou com data ruim', () => {
    const base = {
      shopId: uuid,
      from: 'ana@exemplo.com',
      subject: 'Dúvida',
      receivedAt: '2026-12-16T10:00:00Z',
    };
    expect(tutorEmailReceivedSchema.safeParse({ ...base, shopId: undefined }).success).toBe(false);
    expect(tutorEmailReceivedSchema.safeParse({ ...base, subject: '   ' }).success).toBe(false);
    expect(tutorEmailReceivedSchema.safeParse({ ...base, receivedAt: 'ontem' }).success).toBe(false);
    expect(tutorEmailReceivedSchema.safeParse({ ...base, from: 'sem-arroba' }).success).toBe(false);
  });

  it('recusa resposta enviada com canal fora da lista', () => {
    const ok = responseSentSchema.safeParse({ shopId: uuid, channel: 'portal', clientId: uuid });
    expect(ok.success).toBe(true);
    const bad = responseSentSchema.safeParse({ shopId: uuid, channel: 'whatsapp', clientId: uuid });
    expect(bad.success).toBe(false);
  });
});
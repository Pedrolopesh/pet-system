import { describe, expect, it } from 'vitest';

import {
  AGENT_REPLY_LIMITS,
  SUPPORT_ACK_TEXT,
  supportChannelSchema,
  supportReplySchema,
  tutorSupportMessageSchema,
} from './support.js';

describe('atendimento (PET-14)', () => {
  it('mensagem do tutor: texto obrigatório, até 1000 caracteres, sem espaços nas pontas', () => {
    expect(tutorSupportMessageSchema.safeParse({ body: ' quanto custa a diária? ' }).success).toBe(
      true,
    );
    expect(tutorSupportMessageSchema.safeParse({ body: '  ' }).success).toBe(false);
    expect(tutorSupportMessageSchema.safeParse({ body: 'x'.repeat(1001) }).success).toBe(false);
    expect(tutorSupportMessageSchema.safeParse({}).success).toBe(false);
  });

  it('resposta da creche: texto obrigatório, até 2000 caracteres', () => {
    expect(supportReplySchema.safeParse({ body: 'Recebemos seu pet dia 20.' }).success).toBe(true);
    expect(supportReplySchema.safeParse({ body: '' }).success).toBe(false);
    expect(supportReplySchema.safeParse({ body: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('canal aceita portal, e-mail e WhatsApp (o inbox não precisa ser refeito na entrega 3)', () => {
    for (const canal of ['portal', 'email', 'whatsapp']) {
      expect(supportChannelSchema.safeParse(canal).success).toBe(true);
    }
    expect(supportChannelSchema.safeParse('telegram').success).toBe(false);
  });

  it('teto padrão: 5 respostas do agente por tutor/dia e 60 por creche/dia', () => {
    expect(AGENT_REPLY_LIMITS.perTutorPerDay).toBe(5);
    expect(AGENT_REPLY_LIMITS.perShopPerDay).toBe(60);
  });

  it('o acuse fixo é sempre o mesmo texto', () => {
    expect(SUPPORT_ACK_TEXT).toBe('Recebi, a creche responde em breve.');
  });
});
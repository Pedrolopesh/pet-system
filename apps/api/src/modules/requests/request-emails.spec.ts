import type { RequestView } from '@petsystem/contracts';
import { describe, expect, it, vi } from 'vitest';

import { loadEnv } from '../../config/env.js';
import { RequestEmails } from './request-emails.js';

const env = loadEnv({
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32), // scan-allow: fake
  WEB_URL: 'https://web.exemplo.com/',
});

const view = (patch: Partial<RequestView>) =>
  ({
    status: 'confirmada',
    title: 'Creche',
    petName: 'Bidu',
    startDay: '2026-11-11',
    endDay: '2026-11-11',
    proposal: null,
    refuseReason: null,
    ...patch,
  }) as RequestView;

function setup(email = 'ana@exemplo.com') {
  const send = vi.fn(() => Promise.resolve());
  const findFirst = vi.fn(() => Promise.resolve({ name: 'Ana', email }));
  const prisma = {
    client: { findFirst },
    shop: { findUniqueOrThrow: () => Promise.resolve({ name: 'CTD', slug: 'ctd' }) },
  };
  return { emails: new RequestEmails(prisma as never, { send } as never, env), send, findFirst };
}

const LINK = 'https://web.exemplo.com/portal/reservas/?loja=ctd&v=minhas';

describe('e-mail de pedido (PET-10)', () => {
  it.each([
    ['confirmado', view({}), 'Pedido confirmado · CTD', 'foi confirmado'],
    [
      'mudança proposta',
      view({
        status: 'aguardando_tutor',
        proposal: { changes: ['Sem transporte na ida'], message: 'Van cheia' } as never,
      }),
      'Mudança proposta no seu pedido · CTD',
      'Sem transporte na ida',
    ],
    [
      'recusado',
      view({ status: 'recusada', refuseReason: 'Sem vaga' }),
      'Pedido recusado · CTD',
      'Sem vaga',
    ],
  ])('%s: manda um e-mail com o link de Minhas reservas', async (_, v, subject, body) => {
    const t = setup();
    await t.emails.notify('loja-a', 'c1', v);
    expect(t.send).toHaveBeenCalledTimes(1);
    const [shopId, mail] = t.send.mock.calls[0] as unknown as [string, { subject: string; text: string }];
    expect(shopId).toBe('loja-a');
    expect(mail.subject).toBe(subject);
    expect(mail.text).toContain(body);
    expect(mail.text).toContain(LINK);
  });

  it('busca o tutor só dentro da loja e pula quem não tem e-mail', async () => {
    const t = setup('');
    await t.emails.notify('loja-a', 'c1', view({}));
    expect(t.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', shopId: 'loja-a' } }),
    );
    expect(t.send).not.toHaveBeenCalled();
  });
});

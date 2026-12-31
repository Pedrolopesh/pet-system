import { describe, expect, it } from 'vitest';

import type { Env } from '../../config/env.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { DEMO_TYPES, DemoService } from './demo.service.js';

type Data = {
  businessTypes?: string[];
  products?: { performerRole: string | null }[];
  employees?: { role: string }[];
  pets?: { name: string }[];
  messages?: { body: string; tutorEmail: string }[];
};

const has = (value: string, op: Record<string, unknown>): boolean => {
  const text = op.mode === 'insensitive' ? value.toLowerCase() : value;
  const norm = (s: unknown) => (op.mode === 'insensitive' ? String(s).toLowerCase() : String(s));
  if ('contains' in op) return text.includes(norm(op.contains));
  if ('startsWith' in op) return text.startsWith(norm(op.startsWith));
  return false;
};

/** Prisma falso: guarda linhas e entende só os filtros que isOutOfPattern usa. */
function makeService(data: Data | null) {
  const messageMatches = (where: { OR: Record<string, Record<string, unknown>>[] }) =>
    (data?.messages ?? []).filter((m) =>
      where.OR.some((cond) => {
        if (cond.body) return has(m.body, cond.body);
        if (cond.conversation) return has(m.tutorEmail, (cond.conversation as { tutorEmail: Record<string, unknown> }).tutorEmail);
        return false;
      }),
    ).length;
  const prisma = {
    shop: {
      findFirst: () =>
        Promise.resolve(data ? { id: 'demo', businessTypes: data.businessTypes ?? [...DEMO_TYPES] } : null),
    },
    product: {
      count: ({ where }: { where: { performerRole: string } }) =>
        Promise.resolve((data?.products ?? []).filter((p) => p.performerRole === where.performerRole).length),
    },
    employee: {
      count: ({ where }: { where: { role: string } }) =>
        Promise.resolve((data?.employees ?? []).filter((e) => e.role === where.role).length),
    },
    pet: {
      count: ({ where }: { where: { OR: { name: Record<string, unknown> }[] } }) =>
        Promise.resolve(
          (data?.pets ?? []).filter((p) => where.OR.some((c) => has(p.name, c.name))).length,
        ),
    },
    supportMessage: {
      count: ({ where }: { where: { OR: Record<string, Record<string, unknown>>[] } }) =>
        Promise.resolve(messageMatches(where)),
    },
  };
  return new DemoService(
    prisma as unknown as PrismaService,
    {} as never,
    {} as never,
    { DEMO_DAILY_RESET: true } as Env,
    {} as never,
  );
}

describe('DemoService.isOutOfPattern (PET-218)', () => {
  it('sem loja demo: false', async () => {
    expect(await makeService(null).isOutOfPattern()).toBe(false);
  });

  it('demo íntegra: false', async () => {
    const data: Data = {
      products: [{ performerRole: 'banho' }, { performerRole: null }],
      employees: [{ role: 'gerente' }],
      pets: [{ name: 'Amora' }, { name: 'Max' }],
      messages: [{ body: 'Posso levar o Max amanhã?', tutorEmail: 'marina@exemplo.test' }],
    };
    expect(await makeService(data).isOutOfPattern()).toBe(false);
  });

  it.each<[string, Data]>([
    ['businessTypes diferente', { businessTypes: ['petshop', 'creche', 'clinica'] }],
    ['serviço de veterinário', { products: [{ performerRole: 'veterinario' }] }],
    ['funcionário veterinário', { employees: [{ role: 'veterinario' }] }],
    ['pet com QA no nome', { pets: [{ name: 'Pet QA' }] }],
    ['pet com Teste no nome', { pets: [{ name: 'bartolomeu teste' }] }],
    ['mensagem com QA no corpo', { messages: [{ body: 'teste do qa', tutorEmail: 'marina@exemplo.test' }] }],
    ['mensagem "Sua resposta:"', { messages: [{ body: 'Sua resposta: 10', tutorEmail: 'marina@exemplo.test' }] }],
    ['conversa de tutor qa*', { messages: [{ body: 'Oi', tutorEmail: 'QA-tutor@exemplo.test' }] }],
  ])('%s sozinho: true', async (_nome, data) => {
    expect(await makeService(data).isOutOfPattern()).toBe(true);
  });
});

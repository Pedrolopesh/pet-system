import { describe, expect, it } from 'vitest';

import type { Env } from '../../config/env.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { DEMO_TYPES, DemoService } from './demo.service.js';
import { DEMO_SEED_VERSION } from './sample-data.service.js';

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

describe('DemoService na subida (PET-224)', () => {
  const AGORA = new Date('2026-12-18T15:00:00Z'); // 12h em São Paulo
  type Seed = { demoSeedVersion: number | null; demoSeededAt: Date | null };
  const writes: string[] = [];
  /** `shop` é a loja demo; `common` é uma loja comum (isDemo=false) com dados de ontem e sem versão. */
  function boot(shop: Seed | null, opts: { common?: boolean; realReset?: boolean } = {}) {
    writes.length = 0;
    const rows = [
      ...(shop ? [{ isDemo: true, ...shop }] : []),
      ...(opts.common
        ? [{ isDemo: false, demoSeedVersion: null, demoSeededAt: new Date('2026-12-17T15:00:00Z') }]
        : []),
    ];
    const prisma = {
      $transaction: (ops: unknown[]) => {
        writes.push('transaction');
        return Promise.resolve(ops);
      },
      shop: {
        update: () => {
          writes.push('shop.update');
          return Promise.resolve({});
        },
        // Respeita o filtro isDemo, como o banco: sem ele, a loja comum seria devolvida.
        findFirst: (args: { where?: { isDemo?: boolean }; select: Record<string, boolean> }) => {
          const row = rows.find((r) => args.where?.isDemo === undefined || r.isDemo === args.where.isDemo);
          return Promise.resolve(
            row ? (args.select.demoSeedVersion ? row : { id: 'demo', businessTypes: [...DEMO_TYPES] }) : null,
          );
        },
      },
      product: { count: () => Promise.resolve(0) },
      employee: { count: () => Promise.resolve(0) },
      pet: { count: () => Promise.resolve(0), findMany: () => Promise.resolve([]) },
      supportMessage: { count: () => Promise.resolve(0) },
    };
    const service = new DemoService(
      prisma as unknown as PrismaService,
      {} as never,
      { now: () => AGORA },
      { DEMO_DAILY_RESET: true, SHOP_TIMEZONE: 'America/Sao_Paulo' } as Env,
      {} as never,
    );
    let resets = 0;
    if (!opts.realReset) {
      service.reset = () => {
        resets++;
        return Promise.resolve();
      };
    }
    return { service, resets: () => resets };
  }

  it('dados de hoje com versão antiga: 1 reset', async () => {
    const t = boot({ demoSeedVersion: DEMO_SEED_VERSION - 1, demoSeededAt: new Date('2026-12-18T10:00:00Z') });
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(1);
  });

  it('mesma versão e mesmo dia: 0 resets', async () => {
    const t = boot({ demoSeedVersion: DEMO_SEED_VERSION, demoSeededAt: new Date('2026-12-18T07:00:00Z') });
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(0);
  });

  it('dados de ontem: 1 reset', async () => {
    const t = boot({ demoSeedVersion: DEMO_SEED_VERSION, demoSeededAt: new Date('2026-12-17T15:00:00Z') });
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(1);
  });

  it('demo sem versão gravada: 1 reset', async () => {
    const t = boot({ demoSeedVersion: null, demoSeededAt: null });
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(1);
  });

  it('sem loja demo: 0 resets', async () => {
    const t = boot(null);
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(0);
  });

  it('loja comum (isDemo=false, sem versão, dados de ontem): 0 resets e nenhuma escrita', async () => {
    const t = boot(null, { common: true });
    expect(await t.service.isSeedStale()).toBe(false);
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(0);
    expect(writes).toEqual([]);
  });

  it('loja comum ao lado da demo íntegra: a checagem olha só a demo', async () => {
    const t = boot({ demoSeedVersion: DEMO_SEED_VERSION, demoSeededAt: AGORA }, { common: true });
    await t.service.onApplicationBootstrap();
    expect(t.resets()).toBe(0);
  });

  it('reset de verdade com só uma loja comum: não escreve em nada', async () => {
    const t = boot(null, { common: true, realReset: true });
    await t.service.reset();
    expect(writes).toEqual([]);
  });

  it('falha no reset vai para o log e não derruba a subida', async () => {
    const t = boot({ demoSeedVersion: null, demoSeededAt: null });
    t.service.reset = () => Promise.reject(new Error('boom'));
    await expect(t.service.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});

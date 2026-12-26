import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import type { PrismaClient } from '../../generated/prisma/client.js';
import { QA_SHOPS, qaEmails, seedQaShops } from './qa-seed.js';

function fakePrisma(existing: unknown[] = [], taken: unknown[] = []) {
  const del = () => ({
    deleteMany: vi.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve()),
  });
  const tx = {
    appointment: del(),
    fixedReservation: del(),
    packagePurchase: del(),
    sale: del(),
    shopNotice: del(),
    diaryPost: del(),
    shop: {
      deleteMany: vi.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve()),
      create: vi.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve({ id: 'id' })),
    },
    product: { createMany: vi.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve()) },
    client: { create: vi.fn<(args: unknown) => Promise<unknown>>(() => Promise.resolve()) },
  };
  const prisma = {
    shop: { findMany: vi.fn(() => Promise.resolve(existing)) },
    user: { findMany: vi.fn(() => Promise.resolve(taken)) },
    $transaction: vi.fn((fn: (t: typeof tx) => Promise<void>) => fn(tx)),
  };
  return { prisma: prisma as unknown as PrismaClient, tx };
}

describe('seed das lojas de teste do QA', () => {
  it('cria duas creches com dono, atendente e tutor com pet, só com e-mails .test', async () => {
    const { prisma, tx } = fakePrisma();
    const emails = await seedQaShops(prisma);
    expect(emails).toHaveLength(6);
    expect(emails.every((email) => email.endsWith('.test'))).toBe(true);
    expect(tx.shop.create).toHaveBeenCalledTimes(2);
    const first = tx.shop.create.mock.calls[0]![0] as {
      data: { users: { create: { role: string }[] }; rules: unknown };
    };
    expect(first.data.users.create.map((u) => u.role)).toEqual(['dono', 'atendente']);
    expect(first.data.rules).toBeTruthy();
    expect(tx.client.create).toHaveBeenCalledTimes(2);
    expect(QA_SHOPS[0].rules).not.toEqual(QA_SHOPS[1].rules);
    expect(qaEmails('a').tutor).toBe('tutor-a@qa.test');
  });

  it('PET-141: o nome das creches de teste é comprido (34 letras ou mais), como o caso real do celular', () => {
    expect(QA_SHOPS[0].name).toBe('CTD - Centro de Treinamento Canino');
    for (const shop of QA_SHOPS) expect(shop.name.length).toBeGreaterThanOrEqual(34);
  });

  it('cada creche nasce com serviço de agendamento online (creche e hotel) para o tutor testar até o fim', async () => {
    const { prisma, tx } = fakePrisma();
    await seedQaShops(prisma);
    expect(tx.product.createMany).toHaveBeenCalledTimes(2);
    for (const call of tx.product.createMany.mock.calls) {
      const { data } = call[0] as {
        data: { onlineBooking: boolean; category: string; serviceLine: string }[];
      };
      expect(data.every((s) => s.onlineBooking && s.category === 'servico')).toBe(true);
      expect(data.map((s) => s.serviceLine)).toEqual(['creche', 'hospedagem']);
    }
  });

  it('rodar de novo apaga só as lojas de teste e recria (sem duplicar)', async () => {
    const { prisma, tx } = fakePrisma([
      { slug: 'qa-creche-a', isDemo: false, users: [{ email: 'dono-a@qa.test' }] },
    ]);
    await seedQaShops(prisma);
    expect(tx.shop.deleteMany).toHaveBeenCalledWith({
      where: { slug: { in: ['qa-creche-a', 'qa-creche-b'] } },
    });
    expect(tx.shop.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.shop.create.mock.invocationCallOrder[0]!,
    );
    // Filhos com chave RESTRICT saem antes da loja.
    const children = [
      tx.appointment,
      tx.fixedReservation,
      tx.packagePurchase,
      tx.sale,
      tx.shopNotice,
      tx.diaryPost,
    ];
    for (const child of children) {
      expect(child.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.shop.deleteMany.mock.invocationCallOrder[0]!,
      );
    }
  });

  it('não apaga loja com usuário real nem e-mail de teste de outra loja', async () => {
    const real = fakePrisma([
      { slug: 'qa-creche-a', isDemo: false, users: [{ email: 'a@x.com' }] },
    ]);
    await expect(seedQaShops(real.prisma)).rejects.toThrow();
    expect(real.tx.shop.deleteMany).not.toHaveBeenCalled();
    const taken = fakePrisma([], [{ email: 'dono-a@qa.test' }]);
    await expect(seedQaShops(taken.prisma)).rejects.toThrow();
    expect(taken.tx.shop.deleteMany).not.toHaveBeenCalled();
  });
});

describe('nenhuma rota devolve os e-mails capturados', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });

  it('QA_MAIL_CAPTURE só aparece na configuração e no mailer, nunca em controller', () => {
    const files = walk(join(import.meta.dirname, '..', '..')).filter(
      (f) => f.endsWith('.ts') && !f.includes('generated') && !f.endsWith('.spec.ts'),
    );
    const users = files.filter((f) => readFileSync(f, 'utf8').includes('QA_MAIL_CAPTURE'));
    expect(users.map((f) => f.split('/src/')[1]).sort()).toEqual([
      'common/mail-capture.ts',
      'common/mailer.ts',
      'config/env.ts',
    ]);
  });
});

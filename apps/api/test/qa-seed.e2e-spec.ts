import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { QA_SHOPS, qaEmails, seedQaShops } from '../src/modules/qa/qa-seed.js';
import { createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => ctx.app.close());

const slugs: string[] = QA_SHOPS.map((shop) => shop.slug);

describe('lojas de teste do QA (PET-124)', () => {
  it('refaz as lojas mesmo com dados criados pelo QA, sem duplicar e sem tocar em outra loja', async () => {
    const { prisma } = ctx;
    const other = await signup(ctx);
    const otherShop = await prisma.user.findFirstOrThrow({
      where: { email: other.user.email },
      select: { shopId: true },
    });
    const otherCounts = () =>
      Promise.all([
        prisma.user.count({ where: { shopId: otherShop.shopId } }),
        prisma.shopRules.count({ where: { shopId: otherShop.shopId } }),
        prisma.shop.count({ where: { id: otherShop.shopId } }),
      ]);
    const before = await otherCounts();

    await seedQaShops(prisma);

    // O QA trabalha nas lojas: serviço, agendamento, venda, aviso, post do diário e regra editada.
    for (const def of QA_SHOPS) {
      const shop = await prisma.shop.findFirstOrThrow({
        where: { slug: def.slug },
        include: { users: true, clients: { include: { pets: true } } },
      });
      const owner = shop.users.find((u) => u.role === 'dono')!;
      const client = shop.clients[0]!;
      const service = await prisma.product.create({
        data: { shopId: shop.id, name: 'Diária', category: 'servico', price: 5000, cost: 0 },
      });
      const employee = await prisma.employee.create({
        data: { shopId: shop.id, name: 'Func', role: 'atendente' },
      });
      await prisma.appointment.create({
        data: {
          shopId: shop.id,
          clientId: client.id,
          petId: client.pets[0]!.id,
          serviceId: service.id,
          startsAt: new Date('2026-11-12T11:00:00Z'),
          endsAt: new Date('2026-11-12T21:00:00Z'),
          price: 5000,
        },
      });
      await prisma.sale.create({
        data: {
          shopId: shop.id,
          number: 1,
          employeeId: employee.id,
          payment: 'pix',
          subtotal: 5000,
          total: 5000,
          cost: 0,
        },
      });
      await prisma.shopNotice.create({
        data: { shopId: shop.id, text: 'Aviso', authorId: owner.id, sentAt: new Date() },
      });
      await prisma.diaryPost.create({
        data: { shopId: shop.id, authorId: owner.id, day: '2026-11-12' },
      });
      await prisma.shopRules.update({ where: { shopId: shop.id }, data: { daycareSlots: 99 } });
    }

    await seedQaShops(prisma);

    const inQa = { shop: { slug: { in: slugs } } };
    expect(await prisma.shop.count({ where: { slug: { in: slugs } } })).toBe(2);
    expect(await prisma.user.count({ where: inQa })).toBe(4);
    expect(await prisma.client.count({ where: inQa })).toBe(2);
    expect(await prisma.pet.count({ where: { client: inQa } })).toBe(2);
    expect(await prisma.appointment.count({ where: inQa })).toBe(0);
    expect(await prisma.sale.count({ where: inQa })).toBe(0);
    for (const def of QA_SHOPS) {
      const rules = await prisma.shopRules.findFirstOrThrow({
        where: { shop: { slug: def.slug } },
      });
      expect(rules.daycareSlots).toBe(def.rules.daycareSlots);
      expect(await prisma.user.count({ where: { email: qaEmails(def.key).dono } })).toBe(1);
    }
    // A loja de fora segue intacta.
    expect(await otherCounts()).toEqual(before);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DemoService } from '../src/modules/demo/demo.service.js';
import { createTestApp, type Ctx } from './helpers.js';

let ctx: Ctx;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => ctx.app.close());

describe('restauração das 4h da demo (PET-177)', () => {
  it('apaga o que o QA gravou à mão na demo, em todas as tabelas, e deixa só o exemplo', async () => {
    const { prisma } = ctx;
    const demoService = ctx.app.get(DemoService);
    await demoService.reset();
    await ctx.http().post('/v1/auth/demo').expect(200);
    const shop = await prisma.shop.findFirstOrThrow({ where: { isDemo: true }, select: { id: true } });
    const visitante = await prisma.user.findFirstOrThrow({
      where: { shopId: shop.id },
      select: { id: true, passwordHash: true },
    });
    const shopId = shop.id;

    // O QA grava registros em tabelas que o reset antigo não tocava.
    const cliente = await prisma.client.create({ data: { shopId, name: 'QA P2 Tutor' } });
    await prisma.pet.create({
      data: { clientId: cliente.id, name: 'Bartolomeu Maximiliano QA Teste', species: 'cao' },
    });
    const post = await prisma.diaryPost.create({
      data: { shopId, authorId: visitante.id, day: '2026-12-15', caption: '(teste do QA)' },
    });
    await prisma.diaryMedia.create({
      data: {
        postId: post.id,
        kind: 'foto',
        objectKey: `shops/${shopId}/diary/qa.jpg`,
        url: 'https://exemplo.test/qa.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 10,
        position: 0,
      },
    });
    await prisma.calendarItem.create({
      data: { shopId, kind: 'evento', startDay: '2026-12-20', title: '(teste do QA)' },
    });
    await prisma.shopNotice.create({
      data: { shopId, text: '(teste do QA)', authorId: visitante.id, sentAt: new Date() },
    });
    await prisma.marketingPost.create({
      data: { shopId, type: 'aviso', headline: '(teste do QA)', consentNote: 'QA' },
    });
    await prisma.capacityException.create({
      data: { shopId, day: new Date('2026-12-24T00:00:00Z'), daycareCapacity: 1, note: '(teste do QA)' },
    });
    await prisma.invite.create({
      data: { shopId, role: 'atendente', tokenHash: 'a'.repeat(64), expiresAt: new Date('2027-01-01T00:00:00Z') },
    });
    await prisma.user.create({
      data: { shopId, name: 'QA P2 Tutor', email: 'qa-p2@exemplo.test', passwordHash: visitante.passwordHash },
    });

    await demoService.reset();

    const where = { shopId };
    expect(await prisma.diaryPost.count({ where })).toBe(0);
    expect(await prisma.diaryMedia.count({ where: { post: { shopId } } })).toBe(0);
    expect(await prisma.calendarItem.count({ where })).toBe(0);
    expect(await prisma.shopNotice.count({ where })).toBe(0);
    expect(await prisma.marketingPost.count({ where })).toBe(0);
    expect(await prisma.capacityException.count({ where })).toBe(0);
    expect(await prisma.invite.count({ where })).toBe(0);
    expect(await prisma.user.count({ where: { shopId, email: 'qa-p2@exemplo.test' } })).toBe(0);
    // O Visitante e as sessões dele continuam, e a demo volta com os clientes de exemplo, sem nome de QA.
    expect(await prisma.user.count({ where: { id: visitante.id } })).toBe(1);
    const clientes = await prisma.client.findMany({ where: { shopId }, select: { name: true } });
    expect(clientes.length).toBeGreaterThan(0);
    expect(clientes.some((c) => /QA|Teste/i.test(c.name))).toBe(false);
    const pets = await prisma.pet.findMany({ where: { client: { shopId } }, select: { name: true } });
    expect(pets.some((p) => /QA|Teste/i.test(p.name))).toBe(false);
  });
});

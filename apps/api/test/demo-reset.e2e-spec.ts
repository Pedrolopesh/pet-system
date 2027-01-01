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

    // Reserva fixa aponta para um serviço sem cascata: se ficar, o reset inteiro falha.
    const pet = await prisma.pet.findFirstOrThrow({ where: { clientId: cliente.id } });
    const servico = await prisma.product.findFirstOrThrow({ where: { shopId }, select: { id: true } });
    await prisma.fixedReservation.create({
      data: {
        shopId,
        clientId: cliente.id,
        petId: pet.id,
        serviceId: servico.id,
        weekdays: [1, 3],
        startsOn: '2026-12-21',
      },
    });

    await demoService.reset();

    const where = { shopId };
    expect(await prisma.fixedReservation.count({ where: { shopId, clientId: cliente.id } })).toBe(0);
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

  it('PET-212: o reset tira a clínica de uma demo antiga e regera sem veterinário nem serviço de clínica', async () => {
    const { prisma } = ctx;
    await ctx.app.get(DemoService).reset();
    await ctx.http().post('/v1/auth/demo').expect(200);
    const shop = await prisma.shop.findFirstOrThrow({ where: { isDemo: true }, select: { id: true } });
    // Demo criada antes do card: os 3 tipos ligados.
    await prisma.shop.update({ where: { id: shop.id }, data: { businessTypes: ['petshop', 'creche', 'clinica'] } });

    await ctx.app.get(DemoService).reset();

    const after = await prisma.shop.findUniqueOrThrow({ where: { id: shop.id }, select: { businessTypes: true } });
    expect([...after.businessTypes].sort()).toEqual(['banho', 'creche', 'hotel', 'petshop']);
    expect(await prisma.employee.count({ where: { shopId: shop.id, role: 'veterinario' } })).toBe(0);
    expect(await prisma.product.count({ where: { shopId: shop.id, performerRole: 'veterinario' } })).toBe(0);
    expect(await prisma.sale.count({ where: { shopId: shop.id } })).toBeGreaterThan(0);
  });

  it('PET-214: apaga códigos do tutor e mensagens, deixa 1 usuário e não toca outra loja', async () => {
    const { prisma } = ctx;
    const demoService = ctx.app.get(DemoService);
    await demoService.reset();
    await ctx.http().post('/v1/auth/demo').expect(200);
    const shop = await prisma.shop.findFirstOrThrow({ where: { isDemo: true }, select: { id: true } });
    const shopId = shop.id;
    const visitante = await prisma.user.findFirstOrThrow({ where: { shopId }, select: { passwordHash: true } });
    const expiresAt = new Date('2027-01-01T00:00:00Z');

    const conversa = await prisma.supportConversation.create({
      data: { shopId, tutorEmail: 'qa-tutor@exemplo.test', lastMessageAt: new Date() },
    });
    await prisma.supportMessage.create({
      data: { conversationId: conversa.id, shopId, sender: 'tutor', body: 'Sua resposta: 10' },
    });
    await prisma.tutorLoginCode.create({
      data: { shopId, email: 'qa-tutor@exemplo.test', codeHash: 'b'.repeat(64), expiresAt },
    });
    await prisma.client.create({ data: { shopId, name: 'QA P2 Tutor' } });
    await prisma.user.create({
      data: {
        shopId,
        name: 'Teste QA Profissional',
        email: 'qa-prof@exemplo.test',
        passwordHash: visitante.passwordHash,
      },
    });

    // Segunda loja: precisa sair do reset intacta.
    const outra = await prisma.shop.create({ data: { name: 'Outra Creche PET-214', slug: `outra-pet-214-${Date.now()}` } });
    const outraCliente = await prisma.client.create({ data: { shopId: outra.id, name: 'Marina Souza' } });
    await prisma.tutorLoginCode.create({
      data: { shopId: outra.id, email: 'marina@exemplo.test', codeHash: 'c'.repeat(64), expiresAt },
    });
    await prisma.invite.create({
      data: { shopId: outra.id, role: 'atendente', tokenHash: `d${Date.now()}`.padEnd(64, 'd'), expiresAt },
    });
    await prisma.user.create({
      data: {
        shopId: outra.id,
        name: 'Dona Outra',
        email: `dona-outra-214-${Date.now()}@exemplo.test`,
        passwordHash: visitante.passwordHash,
      },
    });

    // Com DEMO_DAILY_RESET desligado (setup-env), o agendamento das 4h não apaga nada.
    await demoService.dailyReset();
    expect(await prisma.tutorLoginCode.count({ where: { shopId } })).toBe(1);
    expect(await prisma.supportMessage.count({ where: { shopId, body: 'Sua resposta: 10' } })).toBe(1);

    await demoService.reset();

    expect(await prisma.user.findMany({ where: { shopId }, select: { email: true, name: true } })).toEqual([
      { email: 'demo@petsystem.invalid', name: 'Visitante' },
    ]);
    expect(await prisma.invite.count({ where: { shopId } })).toBe(0);
    expect(await prisma.tutorLoginCode.count({ where: { shopId } })).toBe(0);
    expect(await prisma.supportMessage.count({ where: { shopId, body: 'Sua resposta: 10' } })).toBe(0);
    const qa = [
      { name: { contains: 'QA', mode: 'insensitive' as const } },
      { name: { contains: 'Teste', mode: 'insensitive' as const } },
    ];
    expect(await prisma.client.count({ where: { shopId, OR: qa } })).toBe(0);
    expect(await prisma.pet.count({ where: { client: { shopId }, OR: qa } })).toBe(0);
    expect(await prisma.employee.count({ where: { shopId, OR: qa } })).toBe(0);
    const nomes = (await prisma.pet.findMany({ where: { client: { shopId } }, select: { name: true } })).map(
      (p) => p.name,
    );
    expect(nomes).toEqual(expect.arrayContaining(['Amora', 'Max']));

    expect(await prisma.client.count({ where: { id: outraCliente.id } })).toBe(1);
    expect(await prisma.tutorLoginCode.count({ where: { shopId: outra.id } })).toBe(1);
    expect(await prisma.invite.count({ where: { shopId: outra.id } })).toBe(1);
    expect(await prisma.user.count({ where: { shopId: outra.id } })).toBe(1);
    await prisma.shop.delete({ where: { id: outra.id } });
  });
});

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { DEMO_TYPES, DemoService } from '../src/modules/demo/demo.service.js';
import { createTestApp, type Ctx } from './helpers.js';

let ctx: Ctx;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => ctx.app.close());
afterEach(() => vi.restoreAllMocks());

type Mutable = { env: { DEMO_DAILY_RESET: boolean } };

/** Roda o gancho de subida com a flag pedida (o setup dos testes a deixa desligada). */
async function boot(flag: boolean): Promise<void> {
  const service = ctx.app.get(DemoService);
  const env = (service as unknown as Mutable).env;
  env.DEMO_DAILY_RESET = flag;
  try {
    await service.onApplicationBootstrap();
  } finally {
    env.DEMO_DAILY_RESET = false;
  }
}

async function freshDemo(): Promise<string> {
  await ctx.app.get(DemoService).reset();
  await ctx.http().post('/v1/auth/demo').expect(200);
  const shop = await ctx.prisma.shop.findFirstOrThrow({ where: { isDemo: true }, select: { id: true } });
  return shop.id;
}

async function addQaPet(shopId: string): Promise<void> {
  const cliente = await ctx.prisma.client.create({ data: { shopId, name: 'Tutor comum' } });
  await ctx.prisma.pet.create({ data: { clientId: cliente.id, name: 'Pet QA', species: 'cao' } });
}

describe('demo restaurada na subida da API (PET-218)', () => {
  it('demo íntegra: não chama o reset e não apaga nada', async () => {
    const shopId = await freshDemo();
    const ids = () =>
      ctx.prisma.client.findMany({ where: { shopId }, select: { id: true }, orderBy: { id: 'asc' } });
    const before = await ids();
    const reset = vi.spyOn(ctx.app.get(DemoService), 'reset');
    await boot(true);
    expect(reset).toHaveBeenCalledTimes(0);
    expect(await ids()).toEqual(before);
  });

  it('demo com pet e mensagem de QA: reset 1 vez e a demo volta limpa', async () => {
    const shopId = await freshDemo();
    await addQaPet(shopId);
    const conversa = await ctx.prisma.supportConversation.create({
      data: { shopId, tutorEmail: 'qa-tutor@exemplo.test', lastMessageAt: new Date() },
    });
    await ctx.prisma.supportMessage.create({
      data: { conversationId: conversa.id, shopId, sender: 'tutor', body: 'Sua resposta: 10' },
    });
    const reset = vi.spyOn(ctx.app.get(DemoService), 'reset');
    await boot(true);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(await ctx.prisma.pet.count({ where: { client: { shopId }, name: { contains: 'QA' } } })).toBe(0);
    expect(await ctx.prisma.supportMessage.count({ where: { shopId, body: 'Sua resposta: 10' } })).toBe(0);
    expect(await ctx.app.get(DemoService).isOutOfPattern()).toBe(false);
  });

  it('businessTypes diferente de DEMO_TYPES: reset 1 vez e volta para DEMO_TYPES', async () => {
    const shopId = await freshDemo();
    await ctx.prisma.shop.update({
      where: { id: shopId },
      data: { businessTypes: ['petshop', 'creche', 'clinica'] },
    });
    const reset = vi.spyOn(ctx.app.get(DemoService), 'reset');
    await boot(true);
    expect(reset).toHaveBeenCalledTimes(1);
    const shop = await ctx.prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: { businessTypes: true } });
    expect([...shop.businessTypes].sort()).toEqual([...DEMO_TYPES].sort());
  });

  it('funcionário e serviço de clínica contam como fora do padrão', async () => {
    const shopId = await freshDemo();
    const service = ctx.app.get(DemoService);
    const emp = await ctx.prisma.employee.create({ data: { shopId, name: 'Vet', role: 'veterinario' } });
    expect(await service.isOutOfPattern()).toBe(true);
    await ctx.prisma.employee.delete({ where: { id: emp.id } });
    expect(await service.isOutOfPattern()).toBe(false);
    await ctx.prisma.product.create({
      data: { shopId, name: 'Consulta', category: 'servico', price: 100, cost: 0, performerRole: 'veterinario' },
    });
    expect(await service.isOutOfPattern()).toBe(true);
  });

  it('DEMO_DAILY_RESET desligado: demo contaminada não é restaurada', async () => {
    const shopId = await freshDemo();
    await addQaPet(shopId);
    const reset = vi.spyOn(ctx.app.get(DemoService), 'reset');
    await boot(false);
    expect(reset).toHaveBeenCalledTimes(0);
    expect(await ctx.prisma.pet.count({ where: { client: { shopId }, name: 'Pet QA' } })).toBe(1);
  });

  it('loja que não é demo com dados de QA fica intacta', async () => {
    await freshDemo();
    const outra = await ctx.prisma.shop.create({ data: { name: 'Creche real', slug: `real-218-${Date.now()}` } });
    try {
      await addQaPet(outra.id);
      await ctx.prisma.employee.create({ data: { shopId: outra.id, name: 'Vet', role: 'veterinario' } });
      await boot(true);
      expect(await ctx.prisma.pet.count({ where: { client: { shopId: outra.id } } })).toBe(1);
      expect(await ctx.prisma.client.count({ where: { shopId: outra.id } })).toBe(1);
      expect(await ctx.prisma.employee.count({ where: { shopId: outra.id } })).toBe(1);
    } finally {
      await ctx.prisma.shop.delete({ where: { id: outra.id } });
    }
  });

  it('erro no reset: a subida não falha e /health responde ok', async () => {
    const shopId = await freshDemo();
    await addQaPet(shopId);
    vi.spyOn(ctx.app.get(DemoService), 'reset').mockRejectedValue(new Error('falhou'));
    await expect(boot(true)).resolves.toBeUndefined();
    await ctx.http().get('/health').expect(200);
  });
});

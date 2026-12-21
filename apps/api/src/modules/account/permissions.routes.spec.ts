import { randomUUID } from 'node:crypto';

import { type INestApplication } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { GRANTABLE_PERMISSIONS, type UserRole } from '@petsystem/contracts';
import type { Logger as PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AllExceptionsFilter } from '../../common/all-exceptions.filter.js';
import { Clock } from '../../common/clock.js';
import { JwtAuthGuard } from '../../common/jwt-auth.guard.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TokensService } from '../auth/tokens.service.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { PlansService } from './plans.service.js';

/**
 * Permissões por pessoa (PET-22) na camada HTTP: guard, rotas e regras, com o banco em memória.
 * O mesmo fluxo com Postgres (cascade, migration) está em test/permissions.e2e-spec.ts.
 */

const SHOP = '6f1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c';
const OTHER_SHOP = '7a1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c';
const SESSION = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';
const ID = {
  dono: '11111111-1111-4111-8111-111111111111',
  gerente: '22222222-2222-4222-8222-222222222222',
  atendente1: '33333333-3333-4333-8333-333333333333',
  atendente2: '44444444-4444-4444-8444-444444444444',
  outra: '55555555-5555-4555-8555-555555555555',
};
type U = { id: string; shopId: string; role: UserRole; name: string };
const USERS: U[] = [
  { id: ID.dono, shopId: SHOP, role: 'dono', name: 'Dona' },
  { id: ID.gerente, shopId: SHOP, role: 'gerente', name: 'Gerente' },
  { id: ID.atendente1, shopId: SHOP, role: 'atendente', name: 'Atendente 1' },
  { id: ID.atendente2, shopId: SHOP, role: 'atendente', name: 'Atendente 2' },
  { id: ID.outra, shopId: OTHER_SHOP, role: 'dono', name: 'Outra' },
];
type Row = { id: string; shopId: string; userId: string; permission: string; createdAt: Date };

class FakePrisma {
  demo = false;
  rows: Row[] = [];
  user = {
    findFirst: ({ where }: { where: { id: string; shopId?: string } }) => {
      const u = USERS.find((x) => x.id === where.id && (!where.shopId || x.shopId === where.shopId));
      return Promise.resolve(u ? { ...u, shop: { isDemo: this.demo } } : null);
    },
  };
  private view = (r: Row) => ({
    ...r,
    user: { name: USERS.find((u) => u.id === r.userId)!.name },
  });
  userPermission = {
    findUnique: ({
      where: { userId_permission: k },
    }: {
      where: { userId_permission: { userId: string; permission: string } };
    }) =>
      Promise.resolve(
        this.rows.find((r) => r.userId === k.userId && r.permission === k.permission) ?? null,
      ),
    findMany: ({ where }: { where: { shopId: string } }) =>
      Promise.resolve(this.rows.filter((r) => r.shopId === where.shopId).map(this.view)),
    upsert: ({
      where: { userId_permission: k },
      create,
    }: {
      where: { userId_permission: { userId: string; permission: string } };
      create: Omit<Row, 'id' | 'createdAt'>;
    }) => {
      let row = this.rows.find((r) => r.userId === k.userId && r.permission === k.permission);
      if (!row) {
        row = { ...create, id: randomUUID(), createdAt: new Date() };
        this.rows.push(row);
      }
      return Promise.resolve(this.view(row));
    },
    deleteMany: ({ where }: { where: { id: string; shopId: string } }) => {
      const before = this.rows.length;
      this.rows = this.rows.filter((r) => !(r.id === where.id && r.shopId === where.shopId));
      return Promise.resolve({ count: before - this.rows.length });
    },
  };
}

const tokens = {
  verifyAccessToken: (token: string) => Promise.resolve({ userId: token, sessionId: SESSION }),
};
const as = (id: string): [string, string] => ['Authorization', `Bearer ${id}`];

let app: INestApplication;
const prisma = new FakePrisma();
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const silent = { error: () => undefined } as unknown as PinoLogger;
  const moduleRef = await Test.createTestingModule({
    controllers: [AccountController],
    providers: [
      AccountService,
      { provide: PlansService, useValue: {} },
      { provide: Clock, useValue: { now: () => new Date() } },
      { provide: PrismaService, useValue: prisma },
      { provide: TokensService, useValue: tokens },
      { provide: APP_GUARD, useClass: JwtAuthGuard },
      { provide: APP_FILTER, useValue: new AllExceptionsFilter(silent) },
    ],
  }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('v1');
  await app.init();
});
afterAll(async () => app.close());
beforeEach(() => {
  prisma.rows = [];
  prisma.demo = false;
});

const grant = (who: string, userId: string, permission = 'editBrand') =>
  http().post('/v1/account/permissions').set(...as(who)).send({ userId, permission });

describe('permissões por pessoa', () => {
  it('a lista liberável da V1 tem só editBrand', () => {
    expect([...GRANTABLE_PERMISSIONS]).toEqual(['editBrand']);
  });

  it('o dono libera, lista e remove; a repetição não duplica', async () => {
    const first = await grant(ID.dono, ID.atendente1).expect(200);
    expect(first.body).toMatchObject({
      userId: ID.atendente1,
      userName: 'Atendente 1',
      permission: 'editBrand',
    });
    const again = await grant(ID.dono, ID.atendente1).expect(200);
    expect(again.body.id).toBe(first.body.id);
    expect(prisma.rows).toHaveLength(1);

    const list = await http().get('/v1/account/permissions').set(...as(ID.dono)).expect(200);
    expect(list.body).toHaveLength(1);

    await http().delete(`/v1/account/permissions/${first.body.id}`).set(...as(ID.dono)).expect(204);
    expect(prisma.rows).toHaveLength(0);
    await http().delete(`/v1/account/permissions/${first.body.id}`).set(...as(ID.dono)).expect(404);
  });

  it.each(['gerente', 'atendente1', 'atendente2'] as const)(
    '%s recebe 403 em GET, POST e DELETE (mesmo com a liberação)',
    async (who) => {
      prisma.rows.push({
        id: randomUUID(),
        shopId: SHOP,
        userId: ID.atendente1,
        permission: 'editBrand',
        createdAt: new Date(),
      });
      await http().get('/v1/account/permissions').set(...as(ID[who])).expect(403);
      await grant(ID[who], ID.atendente2).expect(403);
      await http()
        .delete(`/v1/account/permissions/${prisma.rows[0]!.id}`)
        .set(...as(ID[who]))
        .expect(403);
      expect(prisma.rows).toHaveLength(1);
    },
  );

  it('chave fora da lista e liberar para o dono dão 400, sem gravar', async () => {
    await grant(ID.dono, ID.atendente1, 'manageAccount').expect(400);
    await grant(ID.dono, ID.atendente1, 'qualquer').expect(400);
    await grant(ID.dono, ID.dono).expect(400);
    expect(prisma.rows).toHaveLength(0);
  });

  it('usuário de outra loja e id inexistente dão 404, sem gravar', async () => {
    await grant(ID.dono, ID.outra).expect(404);
    await grant(ID.dono, randomUUID()).expect(404);
    expect(prisma.rows).toHaveLength(0);
  });

  it('não remove a liberação de outra loja', async () => {
    const id = randomUUID();
    prisma.rows.push({
      id,
      shopId: OTHER_SHOP,
      userId: ID.outra,
      permission: 'editBrand',
      createdAt: new Date(),
    });
    await http().delete(`/v1/account/permissions/${id}`).set(...as(ID.dono)).expect(404);
    expect(prisma.rows).toHaveLength(1);
  });

  it('na demonstração a lista abre, mas liberar e remover dão DEMO_READ_ONLY', async () => {
    prisma.demo = true;
    await http().get('/v1/account/permissions').set(...as(ID.dono)).expect(200);
    const post = await grant(ID.dono, ID.atendente1).expect(403);
    expect(post.body.code).toBe('DEMO_READ_ONLY');
    const del = await http()
      .delete(`/v1/account/permissions/${randomUUID()}`)
      .set(...as(ID.dono))
      .expect(403);
    expect(del.body.code).toBe('DEMO_READ_ONLY');
    expect(prisma.rows).toHaveLength(0);
  });
});

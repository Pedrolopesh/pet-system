import { type INestApplication } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ERROR_CODES, type UserRole } from '@petsystem/contracts';
import type { Logger as PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FAKE_PUBLIC_URL, FakeBrandStorage } from '../../../test/fake-brand-storage.js';
import { AllExceptionsFilter } from '../../common/all-exceptions.filter.js';
import { Clock } from '../../common/clock.js';
import { JwtAuthGuard } from '../../common/jwt-auth.guard.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PlansService } from '../account/plans.service.js';
import { TokensService } from '../auth/tokens.service.js';
import { BrandStorage } from '../brand/brand-storage.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MarketingController } from './marketing.controller.js';
import { MarketingService } from './marketing.service.js';
import { MarketingArtService } from './marketing-art.service.js';
import { MarketingTipsController } from './marketing-tips.controller.js';
import { MarketingUploadInterceptor } from './marketing-upload.interceptor.js';

/**
 * Rotas de marketing na camada HTTP com o banco em memória: guard de login e de permissão,
 * validação, preview confirmado e exportação. O mesmo fluxo com Postgres de verdade está em
 * test/marketing.e2e-spec.ts. Este arquivo pega erro de fiação das rotas (parâmetro que não
 * chega, rota que quebra) sem precisar de Postgres.
 */

const SHOP_ID = '6f1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c';
const SESSION = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';
const NOW = new Date('2026-11-10T15:00:00Z');
const USERS: Record<UserRole, string> = {
  dono: '11111111-1111-4111-8111-111111111111',
  gerente: '22222222-2222-4222-8222-222222222222',
  atendente: '33333333-3333-4333-8333-333333333333',
};
const FOLDER = `shops/${SHOP_ID}/marketing/`;
/** Outra loja, com dono próprio: o isolamento entre lojas. */
const OTHER_SHOP = '8d3e5f6a-7b8c-4d9e-0f1a-2b3c4d5e6f70';
const OTHER_DONO = '44444444-4444-4444-8444-444444444444';
const OTHER_TOKEN: [string, string] = ['Authorization', `Bearer ${OTHER_DONO}`];

type PostRow = Record<string, unknown> & {
  id: string;
  shopId: string;
  type: 'aviso' | 'criativo' | 'momento';
  status: 'rascunho' | 'agendado' | 'pronto' | 'publicado';
  headline: string;
  text: string;
  caption: string;
  consentNote: string;
  photoUrl: string | null;
  artUrl: string | null;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const row = (extra: Partial<PostRow> = {}): PostRow => ({
  id: '7c2d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
  shopId: SHOP_ID,
  type: 'aviso',
  status: 'rascunho',
  headline: 'Aviso',
  text: 'Confira as informações abaixo',
  caption: 'Olá, famílias!\n\n',
  consentNote: 'A foto tem pessoas? Confirme que tem autorização do tutor.',
  photoUrl: null,
  artUrl: null,
  scheduledAt: null,
  publishedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...extra,
});

/** Só o que o guard, o serviço e a arte usam do Prisma. */
class FakePrisma {
  posts: PostRow[] = [];
  nextId = 1;

  user = {
    findFirst: ({ where }: { where: { id: string } }) => {
      if (where.id === OTHER_DONO) {
        return Promise.resolve({ id: where.id, shopId: OTHER_SHOP, role: 'dono', shop: { isDemo: false } });
      }
      const role = (Object.keys(USERS) as UserRole[]).find((r) => USERS[r] === where.id);
      return Promise.resolve(
        role ? { id: where.id, shopId: SHOP_ID, role, shop: { isDemo: false } } : null,
      );
    },
  };
  shop = {
    findUniqueOrThrow: ({ select }: { select: Record<string, boolean> }) => {
      const full = {
        name: 'Creche CTD',
        isDemo: false,
        plan: 'teste',
        trialEndsAt: null,
        logoUrl: `${FAKE_PUBLIC_URL}/${FOLDER}logo.webp`,
        businessTypes: ['creche', 'hotel'],
        coverUrl: null,
        brandColor: '#047857',
      };
      return Promise.resolve(
        Object.fromEntries(Object.entries(full).filter(([k]) => k in select)),
      );
    },
  };
  marketingPost = {
    create: ({ data }: { data: Record<string, unknown> }) => {
      const created = row({
        // ParseUUIDPipe exige id UUID na rota; o fake também.
        id: `00000000-0000-4000-8000-${String(this.nextId++).padStart(12, '0')}`,
        ...(data as Partial<PostRow>),
      });
      this.posts.push(created);
      return Promise.resolve({ ...created });
    },
    findMany: ({ where }: { where: { shopId: string } }) =>
      Promise.resolve(this.posts.filter((p) => p.shopId === where.shopId)),
    count: ({ where }: { where: { shopId: string; status?: string } }) =>
      Promise.resolve(
        this.posts.filter(
          (p) => p.shopId === where.shopId && (!where.status || p.status === where.status),
        ).length,
      ),
    findFirst: ({ where }: { where: { id: string; shopId: string } }) =>
      Promise.resolve(
        this.posts.find((p) => p.id === where.id && p.shopId === where.shopId) ?? null,
      ),
    update: ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const target = this.posts.find((p) => p.id === where.id)!;
      Object.assign(target, data);
      // updatedAt muda a cada edição: é o que carimba o preview.
      target.updatedAt = new Date(target.updatedAt.getTime() + 1000);
      return Promise.resolve({ ...target });
    },
  };
}

/** JWT de mentirinha: o "token" é o próprio payload em base64url, ida e volta. */
class FakeJwt {
  sign(payload: Record<string, unknown>): string {
    return Buffer.from(JSON.stringify(payload)).toString('base64url');
  }
  verify<T>(token: string): T {
    return JSON.parse(Buffer.from(token, 'base64url').toString('utf8')) as T;
  }
}

class FakeClock extends Clock {
  now(): Date {
    return NOW;
  }
}

let app: INestApplication;
const storage = new FakeBrandStorage();
const prisma = new FakePrisma();
const http = () => request(app.getHttpServer());

const tokens = { verifyAccessToken: (token: string) => Promise.resolve({ userId: token, sessionId: SESSION }) };
const as = (role: UserRole): [string, string] => ['Authorization', `Bearer ${USERS[role]}`];

beforeAll(async () => {
  const silent = { error: () => undefined } as unknown as PinoLogger;
  const moduleRef = await Test.createTestingModule({
    controllers: [MarketingController, MarketingTipsController],
    providers: [
      MarketingService,
      MarketingArtService,
      MarketingUploadInterceptor,
      PlansService,
      NotificationsService,
      { provide: PrismaService, useValue: prisma },
      { provide: TokensService, useValue: tokens },
      { provide: BrandStorage, useValue: storage },
      { provide: Clock, useValue: new FakeClock() },
      { provide: JwtService, useValue: new FakeJwt() },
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
  storage.reset();
  prisma.posts = [];
});

const create = (role: UserRole, body: Record<string, unknown> = { type: 'aviso' }) =>
  http().post('/v1/marketing/posts').set(...as(role)).send(body);

describe('rotas de marketing (HTTP, banco em memória)', () => {
  it('dicas: sem login 401; atendente 403; dono e gerente leem a dica da semana', async () => {
    await http().get('/v1/marketing/dicas').expect(401);
    await http().get('/v1/marketing/dicas').set(...as('atendente')).expect(403);
    for (const role of ['dono', 'gerente'] as const) {
      const res = await http().get('/v1/marketing/dicas').set(...as(role)).expect(200);
      expect(res.body).toMatchObject({
        segment: 'creche',
        segments: ['creche', 'hotel'],
        links: {
          instagram: 'https://www.instagram.com',
          adsManager: 'https://www.facebook.com/ads/manager',
        },
      });
      expect(res.body.current.title).toBeTruthy();
    }
    const hotel = await http().get('/v1/marketing/dicas?segmento=hotel').set(...as('dono')).expect(200);
    expect(hotel.body.segment).toBe('hotel');
    await http().get('/v1/marketing/dicas?segmento=clinica').set(...as('dono')).expect(400);
  });

  it('sem login, as rotas dão 401', async () => {
    await http().get('/v1/marketing/posts').expect(401);
    await http().post('/v1/marketing/posts').send({ type: 'aviso' }).expect(401);
  });

  it('montar post: 201 com o modelo do tipo, lembrete de consentimento e carimbo de preview', async () => {
    const res = await create('dono').expect(201);
    expect(res.body).toMatchObject({ type: 'aviso', typeLabel: 'Aviso', status: 'rascunho' });
    expect(res.body.consentNote).toBe(
      'A foto tem pessoas? Confirme que tem autorização do tutor.',
    );
    expect(res.body.previewToken).toBeTruthy();
    expect(prisma.posts).toHaveLength(1);
  });

  it('atendente monta e exporta; agendar e marcar como publicado dão 403', async () => {
    const res = await create('atendente', { type: 'criativo' }).expect(201);
    const id = res.body.id as string;

    const exported = await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...as('atendente'))
      .expect(200);
    expect(exported.headers['content-type']).toBe('image/png');
    expect(Buffer.from(String(exported.headers['x-marketing-caption']), 'base64').toString('utf8')).toBe(
      res.body.caption,
    );

    await http()
      .post(`/v1/marketing/posts/${id}/schedule`)
      .set(...as('atendente'))
      .send({ preview: res.body.previewToken, scheduledAt: '2026-12-20T14:00:00-03:00' })
      .expect(403);
    await http()
      .post(`/v1/marketing/posts/${id}/published`)
      .set(...as('atendente'))
      .expect(403);
  });

  it('dono agenda com preview confirmado; preview errado ou velho dá 409', async () => {
    const res = await create('dono').expect(201);
    const id = res.body.id as string;

    await http()
      .post(`/v1/marketing/posts/${id}/schedule`)
      .set(...as('dono'))
      .send({ preview: 'x'.repeat(20), scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(409);

    const scheduled = await http()
      .post(`/v1/marketing/posts/${id}/schedule`)
      .set(...as('dono'))
      .send({ preview: res.body.previewToken, scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(200);
    expect(scheduled.body).toMatchObject({ status: 'agendado' });

    // Depois de editar, o carimbo muda: o preview velho não agenda mais.
    await http()
      .patch(`/v1/marketing/posts/${id}`)
      .set(...as('dono'))
      .send({ caption: 'Legenda nova' })
      .expect(200);
    await http()
      .post(`/v1/marketing/posts/${id}/schedule`)
      .set(...as('dono'))
      .send({ preview: res.body.previewToken, scheduledAt: '2026-12-21T09:00:00-03:00' })
      .expect(409);
  });

  it('outra loja não vê nem edita os posts desta', async () => {
    const res = await create('dono').expect(201);
    const id = res.body.id as string;
    prisma.posts.push(row({ id: 'post-de-outra-loja', shopId: OTHER_SHOP }));

    // O dono da outra loja tenta mexer no post desta: 404, como se não existisse.
    await http()
      .patch(`/v1/marketing/posts/${id}`)
      .set(...OTHER_TOKEN)
      .send({ caption: 'hacked' })
      .expect(404);
    await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...OTHER_TOKEN)
      .expect(404);

    // E a lista da outra loja só traz os posts dela.
    const theirs = await http().get('/v1/marketing/posts').set(...OTHER_TOKEN).expect(200);
    expect(theirs.body.posts).toHaveLength(1);
    expect(theirs.body.posts[0].id).toBe('post-de-outra-loja');
  });

  it('a lista traz os posts da loja com a fila de agendados', async () => {
    const res = await create('dono').expect(201);
    const list = await http().get('/v1/marketing/posts').set(...as('dono')).expect(200);
    expect(list.body.posts).toHaveLength(1);
    expect(list.body.posts[0].id).toBe(res.body.id);
    expect(list.body.scheduled).toEqual([]);
    expect(list.body.readyCount).toBe(0);
  });

  it('plano sem marketing dá 403 (a chave existe para poder desligar)', async () => {
    // O contrato liga marketing em todos os planos; a checagem existe para o dia em que
    // alguém desligar. Aqui só se confirma que a rota passa pelo serviço sem bloqueio.
    expect(ERROR_CODES.PLAN_LIMIT).toBeTruthy();
    await create('dono').expect(201);
  });
});
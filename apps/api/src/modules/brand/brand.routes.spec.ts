import { randomBytes } from 'node:crypto';

import { type INestApplication, Logger } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { UserRole } from '@petsystem/contracts';
import type { Logger as PinoLogger } from 'nestjs-pino';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { FAKE_PUBLIC_URL, FakeBrandStorage } from '../../../test/fake-brand-storage.js';
import { AllExceptionsFilter } from '../../common/all-exceptions.filter.js';
import { JwtAuthGuard } from '../../common/jwt-auth.guard.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TokensService } from '../auth/tokens.service.js';
import { BrandController } from './brand.controller.js';
import { BrandService } from './brand.service.js';
import { BrandStorage } from './brand-storage.js';
import { BrandUploadInterceptor } from './brand-upload.interceptor.js';

/**
 * Rotas da marca de ponta a ponta na camada HTTP (envio, multer, guard de permissão, R2), com o
 * banco em memória. O mesmo fluxo com Postgres de verdade está em test/brand.e2e-spec.ts.
 */

const MB = 1024 * 1024;
const SHOP_ID = '6f1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c';
const SESSION = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';
const USERS: Record<UserRole, string> = {
  dono: '11111111-1111-4111-8111-111111111111',
  gerente: '22222222-2222-4222-8222-222222222222',
  atendente: '33333333-3333-4333-8333-333333333333',
};
const FOLDER = `shops/${SHOP_ID}/brand/`;

type ShopRow = Record<string, unknown> & {
  logoUrl: string | null;
  coverUrl: string | null;
  brandColor: string | null;
  brandBarColor: string | null;
  brandAccentColor: string | null;
};
const blankShop = (): ShopRow => ({
  id: SHOP_ID,
  name: 'Creche Patinhas',
  isDemo: false,
  businessTypes: ['creche'],
  plan: 'teste',
  trialEndsAt: null,
  opensAt: '08:00',
  closesAt: '19:00',
  slug: 'patinhas',
  bookingEnabled: true,
  bookingNoticeHours: 2,
  cancelNoticeHours: 4,
  bookingWindowDays: 30,
  logoUrl: null,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
});

/** Só o que o guard e o serviço da marca usam do Prisma. */
class FakePrisma {
  shop_ = blankShop();
  writes = 0;
  user = {
    findFirst: ({ where }: { where: { id: string } }) => {
      const role = (Object.keys(USERS) as UserRole[]).find((r) => USERS[r] === where.id);
      return Promise.resolve(
        role ? { id: where.id, shopId: SHOP_ID, role, shop: { isDemo: this.shop_.isDemo } } : null,
      );
    },
  };
  /** Quem tem editBrand liberado por pessoa (PET-22). */
  granted = new Set<string>();
  userPermission = {
    findUnique: ({ where }: { where: { userId_permission: { userId: string } } }) =>
      Promise.resolve(
        this.granted.has(where.userId_permission.userId) ? { id: 'grant' } : null,
      ),
  };
  shop = {
    findUniqueOrThrow: () => Promise.resolve({ ...this.shop_ }),
    update: ({ data }: { data: Partial<ShopRow> }) => {
      this.writes += 1;
      Object.assign(this.shop_, data);
      return Promise.resolve({ ...this.shop_ });
    },
  };
}

const tokens = {
  verifyAccessToken: (token: string) => Promise.resolve({ userId: token, sessionId: SESSION }),
};
const as = (role: UserRole): [string, string] => ['Authorization', `Bearer ${USERS[role]}`];

let app: INestApplication;
const storage = new FakeBrandStorage();
const prisma = new FakePrisma();
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const silent = { error: () => undefined } as unknown as PinoLogger;
  const moduleRef = await Test.createTestingModule({
    controllers: [BrandController],
    providers: [
      BrandService,
      BrandUploadInterceptor,
      { provide: BrandStorage, useValue: storage },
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
  storage.reset();
  prisma.shop_ = blankShop();
  prisma.writes = 0;
  prisma.granted.clear();
  vi.restoreAllMocks();
});

const png = (width: number, height: number, background = '#ba2bd2') =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();

const send = (
  kind: string,
  body: Buffer,
  filename: string,
  contentType: string,
  role: UserRole = 'dono',
) =>
  http()
    .post(`/v1/account/brand/${kind}`)
    .set(...as(role))
    .attach('file', body, { filename, contentType });

const webpSize = async (key: string) => {
  const meta = await sharp(storage.files.get(key)!.body).metadata();
  return { format: meta.format, side: Math.max(meta.width, meta.height) };
};

describe('envio do logo e da capa', () => {
  it('JPG de 25 MB vira WebP de até 512px no R2 e a URL vai para a loja', async () => {
    const jpg = await sharp(randomBytes(3400 * 3000 * 3), {
      raw: { width: 3400, height: 3000, channels: 3 },
    })
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer();
    expect(jpg.length).toBeGreaterThanOrEqual(25 * MB);

    const res = await send('logo', jpg, 'logo.jpg', 'image/jpeg').expect(200);
    const [key] = storage.list(FOLDER);
    expect(key).toMatch(new RegExp(`^${FOLDER}logo-[0-9a-f]{16}\\.webp$`));
    expect(storage.files.get(key!)!.contentType).toBe('image/webp');
    expect(await webpSize(key!)).toEqual({ format: 'webp', side: 512 });
    expect(res.body.logoUrl).toBe(`${FAKE_PUBLIC_URL}/${key}`);
    expect(prisma.shop_.logoUrl).toBe(res.body.logoUrl);
  }, 60_000);

  it('capa vira WebP de até 1600px em capa-{hash}.webp', async () => {
    const res = await send('capa', await png(3200, 1200), 'capa.png', 'image/png').expect(200);
    const [key] = storage.list(FOLDER);
    expect(key).toMatch(new RegExp(`^${FOLDER}capa-[0-9a-f]{16}\\.webp$`));
    expect(await webpSize(key!)).toEqual({ format: 'webp', side: 1600 });
    expect(res.body.coverUrl).toBe(`${FAKE_PUBLIC_URL}/${key}`);
  });

  it('31 MB, SVG ou GIF devolvem 400 sem mexer no banco nem no R2', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } })
      .gif()
      .toBuffer();
    const cases: [Buffer, string, string][] = [
      [Buffer.alloc(31 * MB), 'grande.jpg', 'image/jpeg'],
      [svg, 'logo.svg', 'image/svg+xml'],
      [gif, 'logo.gif', 'image/gif'],
      [svg, 'disfarçado.png', 'image/png'],
    ];
    for (const [body, name, type] of cases) {
      const res = await send('logo', body, name, type).expect(400);
      expect(res.body.code).toBe('INVALID_IMAGE');
    }
    expect(storage.files.size).toBe(0);
    expect(prisma.writes).toBe(0);
    expect(prisma.shop_.logoUrl).toBeNull();
  }, 60_000);

  it('envio sem arquivo ou de tipo de imagem desconhecido devolve 400', async () => {
    await http()
      .post('/v1/account/brand/logo')
      .set(...as('dono'))
      .expect(400);
    await send('fundo', await png(10, 10), 'x.png', 'image/png').expect(400);
  });

  it('ao trocar o logo, só o arquivo novo fica na pasta da loja', async () => {
    await send('logo', await png(600, 600, '#2563eb'), 'a.png', 'image/png').expect(200);
    const [first] = storage.list(FOLDER);
    const res = await send('logo', await png(600, 600, '#047857'), 'b.png', 'image/png').expect(
      200,
    );
    const files = storage.list(FOLDER);
    expect(files).toHaveLength(1);
    expect(files[0]).not.toBe(first);
    expect(res.body.logoUrl).toBe(`${FAKE_PUBLIC_URL}/${files[0]}`);
  });

  it('reenviar a mesma imagem não apaga o arquivo (mesmo hash, mesmo nome)', async () => {
    const same = await png(300, 300);
    await send('logo', same, 'a.png', 'image/png').expect(200);
    await send('logo', same, 'a.png', 'image/png').expect(200);
    expect(storage.list(FOLDER)).toHaveLength(1);
  });

  it('se apagar o antigo falhar, a troca vale e a falha vai para o log', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await send('logo', await png(200, 200, '#2563eb'), 'a.png', 'image/png').expect(200);
    storage.failRemove = true;
    const res = await send('logo', await png(200, 200, '#be123c'), 'b.png', 'image/png').expect(
      200,
    );
    expect(prisma.shop_.logoUrl).toBe(res.body.logoUrl);
    expect(storage.list(FOLDER)).toHaveLength(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Falha ao apagar'));
  });

  it('R2 fora do ar: 503 e o banco não muda', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    storage.failPut = true;
    const res = await send('logo', await png(50, 50), 'a.png', 'image/png').expect(503);
    expect(res.body.code).toBe('STORAGE_UNAVAILABLE');
    expect(prisma.writes).toBe(0);
    storage.failPut = false;
    storage.ready = false;
    await send('logo', await png(50, 50), 'a.png', 'image/png').expect(503);
    expect(prisma.writes).toBe(0);
  });

  it('remover a capa limpa a URL e apaga o arquivo', async () => {
    await send('capa', await png(800, 300), 'c.png', 'image/png').expect(200);
    const res = await http()
      .delete('/v1/account/brand/capa')
      .set(...as('dono'))
      .expect(200);
    expect(res.body.coverUrl).toBeNull();
    expect(storage.list(FOLDER)).toEqual([]);
  });

  it('nunca apaga arquivo fora da pasta da própria loja', async () => {
    const other = `shops/outra-loja/brand/logo-0000000000000000.webp`;
    storage.files.set(other, { body: Buffer.from('x'), contentType: 'image/webp' });
    prisma.shop_.logoUrl = `${FAKE_PUBLIC_URL}/${other}`;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await send('logo', await png(50, 50), 'a.png', 'image/png').expect(200);
    expect(storage.files.has(other)).toBe(true);
  });

  it('a loja de demonstração não troca a marca', async () => {
    prisma.shop_.isDemo = true;
    const res = await send('logo', await png(50, 50), 'a.png', 'image/png').expect(403);
    expect(res.body.code).toBe('DEMO_READ_ONLY');
    expect(storage.files.size).toBe(0);
  });
});

describe('cor principal', () => {
  const color = (brandColor: unknown, role: UserRole = 'dono') =>
    http()
      .patch('/v1/account/brand/color')
      .set(...as(role))
      .send({ brandColor });

  it('#ffff00 (contraste menor que 4,5:1 com o branco) é recusada com 400', async () => {
    await color('#ffff00').expect(400);
    await color('roxo').expect(400);
    expect(prisma.writes).toBe(0);
  });

  it('cor válida é salva em minúsculas e null volta ao padrão', async () => {
    expect((await color('#047857').expect(200)).body.brandColor).toBe('#047857');
    expect((await color('#BE123C').expect(200)).body.brandColor).toBe('#be123c');
    expect((await color(null).expect(200)).body.brandColor).toBeNull();
  });
});

describe('três cores da marca (PET-128)', () => {
  const colors = (body: object) =>
    http()
      .patch('/v1/account/brand/color')
      .set(...as('dono'))
      .send(body);

  it('barra e destaque sem contraste com nenhum texto dão 400 e não gravam', async () => {
    const writes = prisma.writes;
    await colors({ brandColor: '#047857', brandBarColor: '#787878' }).expect(400);
    await colors({ brandColor: '#047857', brandAccentColor: '#787878' }).expect(400);
    expect(prisma.writes).toBe(writes);
  });

  it('salva as três cores; só a principal não mexe nas outras duas', async () => {
    const res = await colors({
      brandColor: '#047857',
      brandBarColor: '#FDE68A',
      brandAccentColor: '#c2410c',
    }).expect(200);
    expect(res.body).toMatchObject({
      brandColor: '#047857',
      brandBarColor: '#fde68a',
      brandAccentColor: '#c2410c',
    });
    const legacy = await colors({ brandColor: '#be123c' }).expect(200);
    expect(legacy.body).toMatchObject({ brandBarColor: '#fde68a', brandAccentColor: '#c2410c' });
  });
});

describe('permissão editBrand', () => {
  it.each(['gerente', 'atendente'] as const)(
    '%s recebe 403 em todas as rotas da marca',
    async (role) => {
      const image = await png(20, 20);
      for (const res of [
        await send('logo', image, 'a.png', 'image/png', role),
        await send('capa', image, 'a.png', 'image/png', role),
        await http()
          .delete('/v1/account/brand/logo')
          .set(...as(role)),
        await http()
          .patch('/v1/account/brand/color')
          .set(...as(role))
          .send({ brandColor: '#047857' }),
      ]) {
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('FORBIDDEN');
      }
      expect(storage.files.size).toBe(0);
      expect(prisma.writes).toBe(0);
    },
  );

  it('pessoa liberada passa; quem não foi liberado segue com 403; tirar a liberação vale já', async () => {
    const color = (role: UserRole) =>
      http()
        .patch('/v1/account/brand/color')
        .set(...as(role))
        .send({ brandColor: '#047857' });
    prisma.granted.add(USERS.atendente);
    await color('atendente').expect(200);
    await color('gerente').expect(403);
    prisma.granted.delete(USERS.atendente);
    await color('atendente').expect(403);
  });

  it('sem login, 401', async () => {
    await http().patch('/v1/account/brand/color').send({ brandColor: '#047857' }).expect(401);
  });
});

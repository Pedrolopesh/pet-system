import { randomBytes } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { UserRole } from '@petsystem/contracts';
import type { Logger as PinoLogger } from 'nestjs-pino';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FAKE_PRIVATE_URL, FakePrivateStorage } from '../../../test/fake-private-storage.js';
import { AllExceptionsFilter } from '../../common/all-exceptions.filter.js';
import { JwtAuthGuard } from '../../common/jwt-auth.guard.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TokensService } from '../auth/tokens.service.js';
import { PetPhotoController } from './pet-photo.controller.js';
import { PetPhotoService } from './pet-photo.service.js';
import { PetPhotoUploadInterceptor } from './pet-photo-upload.interceptor.js';
import { PrivateStorage } from './private-storage.js';

/**
 * Foto do pet de ponta a ponta na camada HTTP do painel (multer, guard, serviço, R2 falso) e no
 * serviço (portal, exclusão, nova tentativa), com o banco em memória. O mesmo fluxo com Postgres,
 * portal e cascata do cliente está em test/pet-photo.e2e-spec.ts.
 */

const MB = 1024 * 1024;
const SHOP = '6f1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c';
const OTHER_SHOP = '7a1c2b3a-1d2e-4f5a-8b9c-0d1e2f3a4b5c';
const SESSION = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';
const STAFF = '33333333-3333-4333-8333-333333333333';
const OTHER_STAFF = '44444444-4444-4444-8444-444444444444';
const TUTOR_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TUTOR_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PET_A = '11111111-aaaa-4111-8111-111111111111';
const PET_B = '22222222-bbbb-4222-8222-222222222222';
const PET_OTHER_SHOP = '33333333-cccc-4333-8333-333333333333';

type PetRow = {
  id: string;
  name: string;
  species: 'cao' | 'gato' | 'outro';
  breed: string;
  photoKey: string | null;
  clientId: string;
  shopId: string;
};
type Pending = { id: string; key: string; attempts: number; lastError: string | null; createdAt: Date };

class FakePrisma {
  pets: PetRow[] = [];
  pending: Pending[] = [];
  writes = 0;
  user = {
    findFirst: ({ where }: { where: { id: string } }) => {
      const shopId = where.id === STAFF ? SHOP : where.id === OTHER_STAFF ? OTHER_SHOP : null;
      return Promise.resolve(
        shopId
          ? { id: where.id, shopId, role: 'atendente' as UserRole, shop: { isDemo: false } }
          : null,
      );
    },
  };
  pet = {
    findFirst: ({
      where,
    }: {
      where: { id: string; client: { shopId: string; id?: string } };
    }) => {
      const row = this.pets.find(
        (p) =>
          p.id === where.id &&
          p.shopId === where.client.shopId &&
          (!where.client.id || p.clientId === where.client.id),
      );
      return Promise.resolve(row ? { ...row } : null);
    },
    update: ({ where, data }: { where: { id: string }; data: { photoKey: string } }) => {
      this.writes += 1;
      const row = this.pets.find((p) => p.id === where.id)!;
      row.photoKey = data.photoKey;
      return Promise.resolve({ ...row });
    },
  };
  pendingR2Deletion = {
    create: ({ data }: { data: { key: string; lastError?: string } }) => {
      const row = {
        id: `p${this.pending.length + 1}`,
        key: data.key,
        attempts: 0,
        lastError: data.lastError ?? null,
        createdAt: new Date(),
      };
      this.pending.push(row);
      return Promise.resolve(row);
    },
    findMany: () => Promise.resolve(this.pending.map((p) => ({ ...p }))),
    delete: ({ where }: { where: { id: string } }) => {
      this.pending = this.pending.filter((p) => p.id !== where.id);
      return Promise.resolve();
    },
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: { attempts: { increment: number }; lastError: string };
    }) => {
      const row = this.pending.find((p) => p.id === where.id)!;
      row.attempts += data.attempts.increment;
      row.lastError = data.lastError;
      return Promise.resolve();
    },
  };

  reset(): void {
    this.writes = 0;
    this.pending = [];
    this.pets = [
      pet(PET_A, TUTOR_A, SHOP),
      pet(PET_B, TUTOR_B, SHOP),
      pet(PET_OTHER_SHOP, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', OTHER_SHOP),
    ];
  }
}

const pet = (id: string, clientId: string, shopId: string): PetRow => ({
  id,
  name: 'Bidu',
  species: 'cao',
  breed: '',
  photoKey: null,
  clientId,
  shopId,
});

const tokens = {
  verifyAccessToken: (token: string) => Promise.resolve({ userId: token, sessionId: SESSION }),
};
const as = (id: string): [string, string] => ['Authorization', `Bearer ${id}`];

let app: INestApplication;
const storage = new FakePrivateStorage();
const prisma = new FakePrisma();
let photos: PetPhotoService;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const silent = { error: () => undefined } as unknown as PinoLogger;
  const moduleRef = await Test.createTestingModule({
    controllers: [PetPhotoController],
    providers: [
      PetPhotoService,
      PetPhotoUploadInterceptor,
      { provide: PrivateStorage, useValue: storage },
      { provide: PrismaService, useValue: prisma },
      { provide: TokensService, useValue: tokens },
      { provide: APP_GUARD, useClass: JwtAuthGuard },
      { provide: APP_FILTER, useValue: new AllExceptionsFilter(silent) },
    ],
  }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('v1');
  await app.init();
  photos = app.get(PetPhotoService);
});
afterAll(async () => app.close());
beforeEach(() => {
  storage.reset();
  prisma.reset();
});

const image = (
  format: 'jpeg' | 'png' | 'webp',
  width = 1600,
  height = 1200,
  background = '#ba2bd2',
) => sharp({ create: { width, height, channels: 3, background } })[format]().toBuffer();

const send = (petId: string, body: Buffer, filename: string, contentType: string, user = STAFF) =>
  http()
    .put(`/v1/pets/${petId}/photo`)
    .set(...as(user))
    .attach('file', body, { filename, contentType });

const row = (id: string) => prisma.pets.find((p) => p.id === id)!;
const FOLDER = `shops/${SHOP}/pets/`;

describe('envio da foto pelo painel', () => {
  it('JPEG de até 5 MB vira JPEG de até 800 px em shops/{shopId}/pets/{petId}.jpg', async () => {
    const jpg = await sharp(randomBytes(2700 * 2300 * 3), {
      raw: { width: 2700, height: 2300, channels: 3 },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    expect(jpg.length).toBeGreaterThan(4 * MB);
    expect(jpg.length).toBeLessThanOrEqual(5 * MB);

    const res = await send(PET_A, jpg, 'bidu.jpg', 'image/jpeg').expect(200);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.jpg`]);
    expect(row(PET_A).photoKey).toBe(`${FOLDER}${PET_A}.jpg`);
    const meta = await sharp(storage.files.get(`${FOLDER}${PET_A}.jpg`)!.body).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width, meta.height)).toBe(800);
    expect(storage.files.get(`${FOLDER}${PET_A}.jpg`)!.contentType).toBe('image/jpeg');
    expect(res.body).toMatchObject({ id: PET_A, name: 'Bidu' });
    expect(res.body.photoUrl).toContain(`${FAKE_PRIVATE_URL}/${FOLDER}${PET_A}.jpg`);
  }, 60_000);

  it('PNG e WebP também entram, e o tipo vale pelo conteúdo, não pelo content-type', async () => {
    await send(PET_A, await image('png', 300, 300), 'a.png', 'image/png').expect(200);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.png`]);
    // Um WebP mandado como "image/jpeg" é aceito como WebP.
    await send(PET_B, await image('webp', 300, 300), 'b.jpg', 'image/jpeg').expect(200);
    expect(row(PET_B).photoKey).toBe(`${FOLDER}${PET_B}.webp`);
  });

  it('a foto aparece só por link assinado: sem assinatura o acesso é negado e a validade é de até 1 h', async () => {
    const res = await send(PET_A, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg').expect(200);
    const url = res.body.photoUrl as string;
    expect(storage.serve(url)).not.toBeNull();
    expect(storage.serve(`${FAKE_PRIVATE_URL}/${storage.keyOfUrl(url)}`)).toBeNull();
    expect(Number(new URL(url).searchParams.get('X-Amz-Expires'))).toBeLessThanOrEqual(3600);
    expect(Math.max(...storage.ttls)).toBeLessThanOrEqual(3600);
  });

  it('ao trocar por outra extensão, grava a nova e apaga a antiga do R2', async () => {
    await send(PET_A, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg').expect(200);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.jpg`]);
    const res = await send(PET_A, await image('png', 300, 300), 'a.png', 'image/png').expect(200);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.png`]);
    expect(row(PET_A).photoKey).toBe(`${FOLDER}${PET_A}.png`);
    expect(res.body.photoUrl).toContain(`${PET_A}.png`);
    expect(prisma.pending).toEqual([]);
  });

  it('trocar pela mesma extensão sobrescreve o arquivo e não apaga nada', async () => {
    await send(PET_A, await image('jpeg', 300, 300, '#111111'), 'a.jpg', 'image/jpeg').expect(200);
    const first = storage.files.get(`${FOLDER}${PET_A}.jpg`)!.body;
    await send(PET_A, await image('jpeg', 300, 300, '#eeeeee'), 'b.jpg', 'image/jpeg').expect(200);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.jpg`]);
    expect(storage.files.get(`${FOLDER}${PET_A}.jpg`)!.body.equals(first)).toBe(false);
  });

  it('6 MB, PDF e arquivo disfarçado dão 400 INVALID_MEDIA e o pet mantém a foto anterior', async () => {
    await send(PET_A, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg').expect(200);
    const before = row(PET_A).photoKey;
    const writes = prisma.writes;
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
    const cases: [Buffer, string, string][] = [
      [Buffer.alloc(6 * MB, 1), 'grande.jpg', 'image/jpeg'],
      [pdf, 'ficha.pdf', 'application/pdf'],
      [pdf, 'disfarcado.jpg', 'image/jpeg'],
      [Buffer.alloc(0), 'vazio.jpg', 'image/jpeg'],
    ];
    for (const [body, name, type] of cases) {
      const res = await send(PET_A, body, name, type).expect(400);
      expect(res.body.code).toBe('INVALID_MEDIA');
    }
    // Sem o campo "file" também é 400.
    await http()
      .put(`/v1/pets/${PET_A}/photo`)
      .set(...as(STAFF))
      .expect(400);
    expect(row(PET_A).photoKey).toBe(before);
    expect(prisma.writes).toBe(writes);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.jpg`]);
  });

  it('funcionário de outra loja recebe 404 e nada é gravado', async () => {
    await send(PET_A, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg', OTHER_STAFF).expect(404);
    await send(PET_OTHER_SHOP, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg').expect(404);
    expect(storage.files.size).toBe(0);
    expect(prisma.writes).toBe(0);
  });

  it('sem login dá 401 e com R2 fora do ar dá 503 sem mexer no pet', async () => {
    await http().put(`/v1/pets/${PET_A}/photo`).expect(401);
    storage.failPut = true;
    const res = await send(PET_A, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg').expect(503);
    expect(res.body.code).toBe('STORAGE_UNAVAILABLE');
    storage.failPut = false;
    storage.ready = false;
    await send(PET_A, await image('jpeg', 300, 300), 'a.jpg', 'image/jpeg').expect(503);
    expect(row(PET_A).photoKey).toBeNull();
    expect(prisma.writes).toBe(0);
  });
});

describe('envio da foto pelo tutor (mesmo serviço do portal, com o cliente do token)', () => {
  const jpeg = () => image('jpeg', 400, 400);

  it('tutor A grava a foto do próprio pet', async () => {
    const out = await photos.upload({ shopId: SHOP, clientId: TUTOR_A }, PET_A, await jpeg());
    expect(out.photoUrl).toContain(`${FOLDER}${PET_A}.jpg`);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.jpg`]);
  });

  it('tutor A no pet do tutor B dá 404 e nada é gravado', async () => {
    await expect(
      photos.upload({ shopId: SHOP, clientId: TUTOR_A }, PET_B, await jpeg()),
    ).rejects.toMatchObject({ status: 404 });
    expect(storage.files.size).toBe(0);
    expect(prisma.writes).toBe(0);
    expect(row(PET_B).photoKey).toBeNull();
  });

  it('a troca feita pela equipe vale na leitura seguinte do tutor', async () => {
    await photos.upload({ shopId: SHOP, clientId: TUTOR_A }, PET_A, await jpeg());
    await send(PET_A, await image('png', 300, 300), 'a.png', 'image/png').expect(200);
    expect(await photos.urlFor(row(PET_A).photoKey)).toContain(`${PET_A}.png`);
    expect(storage.list(FOLDER)).toEqual([`${FOLDER}${PET_A}.png`]);
  });
});

describe('exclusão do arquivo ao apagar o pet', () => {
  const key = `${FOLDER}${PET_A}.jpg`;

  it('apaga o arquivo do R2', async () => {
    await storage.put(key, Buffer.from('x'), 'image/jpeg');
    await photos.discard([key, null, undefined]);
    expect(storage.files.size).toBe(0);
    expect(prisma.pending).toEqual([]);
  });

  it('com o R2 fora do ar a chave fica registrada e o job apaga depois', async () => {
    await storage.put(key, Buffer.from('x'), 'image/jpeg');
    storage.failRemove = true;
    await photos.discard([key]);
    expect(prisma.pending.map((p) => p.key)).toEqual([key]);
    expect(storage.files.has(key)).toBe(true);

    // Ainda fora do ar: a tentativa conta e a pendência continua.
    expect(await photos.retryPending()).toBe(0);
    expect(prisma.pending).toHaveLength(1);
    expect(prisma.pending[0]!.attempts).toBe(1);

    storage.failRemove = false;
    expect(await photos.retryPending()).toBe(1);
    expect(prisma.pending).toEqual([]);
    expect(storage.files.has(key)).toBe(false);
  });

  it('R2 sem configuração: registra a pendência sem tentar apagar', async () => {
    storage.ready = false;
    await photos.discard([key]);
    expect(prisma.pending.map((p) => p.key)).toEqual([key]);
    expect(await photos.retryPending()).toBe(0);
    expect(prisma.pending[0]!.attempts).toBe(0);
  });
});

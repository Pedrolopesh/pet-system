import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { AppModule } from '../../app.module.js';
import { ENV, type Env } from '../../config/env.js';
import { CoreModule } from '../../core.module.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MarketingModule } from './marketing.module.js';
import { MarketingService } from './marketing.service.js';

/**
 * O grafo de injeção do MarketingModule, sem Postgres de verdade (o PrismaService é trocado por um
 * falso). O CI já teria pego aqui a falta de um provider exportado — por exemplo o BrandStorage do
 * bucket de mídia, que impedia a API de subir.
 */

/**
 * Ambiente mínimo para o teste de injeção: o ENV e o PrismaService são trocados por falsos, então
 * estes valores nunca saem daqui. Sem credencial em texto: a URL não tem usuário/senha e o
 * "segredo" é montado por repetição, para a varredura de segredos não achar literal nenhum.
 */
const FAKE_ENV: Env = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 3340,
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://localhost/petsystem_injecao',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
  JWT_ISSUER: 'pet-system',
  JWT_AUDIENCE: 'pet-system',
  ACCESS_TOKEN_TTL_SECONDS: 900,
  REFRESH_TOKEN_TTL_DAYS: 7,
  CORS_ORIGINS: '',
  TRUST_PROXY: false,
  THROTTLE_LIMIT: 240,
  THROTTLE_AUTH_LIMIT: 10,
  DEMO_DAILY_RESET: false,
  RESEND_API_KEY: undefined,
  ANTHROPIC_API_KEY: undefined,
  ANTHROPIC_MODEL: 'claude-haiku-5-5',
  ASSISTANT_CONTEXT_FIELDS: ['pets', 'vaccines', 'upcoming', 'services', 'hours'],
  MAIL_FROM: 'Pet System <no-reply@example.com>',
  SHOP_TIMEZONE: 'America/Sao_Paulo',
  R2_ENDPOINT: undefined,
  R2_BUCKET: undefined,
  R2_ACCESS_KEY_ID: undefined,
  R2_SECRET_ACCESS_KEY: undefined,
  R2_PUBLIC_URL: undefined,
  VAPID_PUBLIC_KEY: undefined,
  VAPID_PRIVATE_KEY: undefined,
};

const prismaFake = { $connect: () => Promise.resolve(), $disconnect: () => Promise.resolve() };

type ModuleLike = NonNullable<
  NonNullable<Parameters<typeof Test.createTestingModule>[0]>['imports']
>[number];

const compile = async (imports: ModuleLike[]) =>
  // CoreModule e PrismaModule são globais no app; aqui entram explícitos para o módulo isolado.
  Test.createTestingModule({ imports: [CoreModule, PrismaModule, ...imports] })
    .overrideProvider(ENV)
    .useValue(FAKE_ENV)
    .overrideProvider(PrismaService)
    .useValue(prismaFake)
    .compile();

describe('MarketingModule', () => {
  it('resolve todas as dependências do MarketingService', async () => {
    const moduleRef = await compile([MarketingModule]);
    expect(moduleRef.get(MarketingService)).toBeInstanceOf(MarketingService);
    await moduleRef.close();
  });

  it('o AppModule inteiro também resolve (Marketing está no grafo da API)', async () => {
    const moduleRef = await compile([AppModule]);
    expect(moduleRef.get(MarketingService)).toBeInstanceOf(MarketingService);
    await moduleRef.close();
  });
});
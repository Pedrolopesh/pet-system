import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AuthResponse } from '@petsystem/contracts';
import request from 'supertest';

import { AppModule } from '../src/app.module.js';
import { Clock } from '../src/common/clock.js';
import { type Mail, Mailer } from '../src/common/mailer.js';
import {
  AssistantProvider,
  type ProviderInput,
} from '../src/modules/assistant/assistant-provider.js';
import { BrandStorage } from '../src/modules/brand/brand-storage.js';
import { MediaStorage } from '../src/modules/diary/media-storage.js';
import { Transcriber } from '../src/modules/transcription/transcriber.js';
import { InstagramClient } from '../src/modules/instagram/instagram.service.js';
import { PrivateStorage } from '../src/modules/pet-photo/private-storage.js';
import { SupportAgent, type SupportAgentInput } from '../src/modules/support/support-agent.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';
import { FakeBrandStorage } from './fake-brand-storage.js';
import { FakeInstagramClient } from './fake-instagram.js';
import { FakeMediaStorage } from './fake-media-storage.js';
import { FakePrivateStorage } from './fake-private-storage.js';
import { FakeTranscriber } from './fake-transcriber.js';

export class TestClock extends Clock {
  constructor(private current: Date) {
    super();
  }
  now(): Date {
    return this.current;
  }
  set(iso: string): void {
    this.current = new Date(iso);
  }
}

/** E-mail capturado pelo teste (nada é enviado de verdade). */
export class FakeMailer extends Mailer {
  readonly sent: Mail[] = [];
  send(message: Mail): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }
  lastCode(to: string): string | undefined {
    return [...this.sent]
      .reverse()
      .find((m) => m.to === to)
      ?.text.match(/é (\d{6})\./)?.[1];
  }
}

/** Agente de atendimento (PET-14) de teste: nada é chamado no provedor de modelo. */
export class FakeSupportAgent extends SupportAgent {
  /** O que chegou ao "modelo" em cada chamada (dados cadastrados + mensagem). */
  readonly inputs: SupportAgentInput[] = [];
  /** O teste configura a resposta: texto fixo ou função sobre a entrada. */
  answer: string | ((input: SupportAgentInput) => string | null) | null =
    'O valor está no cadastro da creche.';

  reply(input: SupportAgentInput): Promise<string | null> {
    this.inputs.push(input);
    const answer = this.answer;
    return Promise.resolve(typeof answer === 'function' ? answer(input) : answer);
  }
}

/** Provedor de IA do portal (PET-36) de teste: nada sai para a Anthropic. */
export class FakeAssistantProvider extends AssistantProvider {
  /** Tudo o que chegaria ao provedor (prompt do sistema e conversa). */
  readonly inputs: ProviderInput[] = [];
  /** Texto fixo, função sobre a entrada ou erro (provedor fora do ar). */
  answer: string | ((input: ProviderInput) => string) | Error = 'Resposta do agente.';

  /** Quando definido, a resposta espera esta promessa (simula um provedor lento). */
  gate: Promise<void> | null = null;

  async reply(input: ProviderInput): Promise<string> {
    this.inputs.push(input);
    await this.gate;
    const answer = this.answer;
    if (answer instanceof Error) throw answer;
    return typeof answer === 'function' ? answer(input) : answer;
  }
}

export type Ctx = {
  app: INestApplication;
  prisma: PrismaService;
  clock: TestClock;
  mailer: FakeMailer;
  /** Bucket da marca em memória (nada vai para o R2). */
  storage: FakeBrandStorage;
  /** Bucket de mídia do diário em memória. */
  media: FakeMediaStorage;
  /** Bucket privado de pets e diário (PET-35) em memória. */
  petFiles: FakePrivateStorage;
  /** Fonte dos itens do Instagram (PET-13): nada é buscado de fora. */
  instagram: FakeInstagramClient;
  /** Adaptador do agente de atendimento (PET-14): o teste vê quantas vezes foi chamado. */
  agent: FakeSupportAgent;
  /** Provedor de IA do agente do portal (PET-36). */
  assistant: FakeAssistantProvider;
  /** Serviço de transcrição simulado (PET-234). */
  transcriber: FakeTranscriber;
  http: () => ReturnType<typeof request>;
};

// Meio-dia de uma terça em Brasília
export const NOW = '2026-11-10T15:00:00Z';

export async function createTestApp(overrides: { mailer?: Mailer } = {}): Promise<Ctx> {
  const clock = new TestClock(new Date(NOW));
  const mailer = overrides.mailer ?? new FakeMailer();
  const storage = new FakeBrandStorage();
  const media = new FakeMediaStorage();
  const petFiles = new FakePrivateStorage();
  const instagram = new FakeInstagramClient();
  const agent = new FakeSupportAgent();
  const assistant = new FakeAssistantProvider();
  const transcriber = new FakeTranscriber();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(InstagramClient)
    .useValue(instagram)
    .overrideProvider(AssistantProvider)
    .useValue(assistant)
    .overrideProvider(SupportAgent)
    .useValue(agent)
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(Mailer)
    .useValue(mailer)
    .overrideProvider(BrandStorage)
    .useValue(storage)
    .overrideProvider(MediaStorage)
    .useValue(media)
    .overrideProvider(Transcriber)
    .useValue(transcriber)
    .overrideProvider(PrivateStorage)
    .useValue(petFiles)
    .compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  setupApp(app);
  await app.init();
  return {
    app,
    clock,
    mailer: mailer as FakeMailer,
    storage,
    media,
    petFiles,
    instagram,
    agent,
    assistant,
    transcriber,
    prisma: app.get(PrismaService),
    http: () => request(app.getHttpServer()),
  };
}

/** Senhas falsas usadas só nos testes. */
export const PASSWORD = 'senha-forte-123'; // scan-allow: fake gitleaks:allow
export const OTHER_PASSWORD = 'outra-senha-1'; // scan-allow: fake

export const uniqueEmail = (prefix = 'dono'): string => `${prefix}-${randomUUID()}@exemplo.com`;

/** Cria uma loja nova e devolve a sessão. */
export async function signup(ctx: Ctx, withSampleData = false): Promise<AuthResponse> {
  const res = await ctx
    .http()
    .post('/v1/auth/signup')
    .send({
      shopName: 'Loja Teste',
      name: 'Dona',
      email: uniqueEmail(),
      password: PASSWORD,
      withSampleData,
    }) // scan-allow: fake
    .expect(201);
  return res.body as AuthResponse;
}

export const bearer = (session: { accessToken: string }): [string, string] => [
  'Authorization',
  `Bearer ${session.accessToken}`,
];

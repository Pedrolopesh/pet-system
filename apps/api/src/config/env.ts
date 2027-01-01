import { z } from 'zod';

const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);
const bool = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((value) => value === 'true');

/** Variáveis de ambiente. A API não sobe se alguma faltar ou for inválida. */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(3340),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'precisa ter pelo menos 32 caracteres'),
  JWT_ISSUER: z.string().min(1).default('petsystem-api'),
  JWT_AUDIENCE: z.string().min(1).default('petsystem-web'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  /** Origens web permitidas (CORS), separadas por vírgula. Vazio = CORS desligado. */
  CORS_ORIGINS: z.string().default(''),
  /** Endereço do web usado nos links dos e-mails. Vazio = a primeira origem de CORS_ORIGINS. */
  WEB_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  /** Ligue atrás de um proxy reverso para o rate limit ver o IP real. */
  TRUST_PROXY: bool('false'),
  /** Requisições por minuto por IP: geral e nas rotas de autenticação. */
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(240),
  THROTTLE_AUTH_LIMIT: z.coerce.number().int().positive().default(10),
  /** Restaura a loja de demonstração todo dia às 4h (horário de Brasília). */
  DEMO_DAILY_RESET: bool('true'),
  /** E-mail transacional (Resend). Sem chave, nada é enviado (desenvolvimento). */
  RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /**
   * QA (PET-124): caminho absoluto de um arquivo que recebe os e-mails enviados a endereços .test
   * (com o código de entrada). Só homologação; vazio = desligado. Nunca em produção.
   */
  QA_MAIL_CAPTURE: z.preprocess(emptyToUndefined, z.string().startsWith('/').optional()),
  MAIL_FROM: z.string().default('Pet System <no-reply@example.com>'),
  /** Fuso usado para agrupar vendas por dia nos relatórios. */
  SHOP_TIMEZONE: z.preprocess(emptyToUndefined, z.string().default('America/Sao_Paulo')),
  /**
   * Bucket do Cloudflare R2 com as imagens da marca das lojas. A chave só acessa esse bucket e vem
   * do OpenBao. Sem estas variáveis, o envio de logo e capa responde 503.
   */
  R2_ENDPOINT: z.preprocess(emptyToUndefined, z.url().optional()),
  R2_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  R2_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  R2_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /** Endereço público de leitura do bucket (domínio próprio ou r2.dev), sem barra no fim. */
  R2_PUBLIC_URL: z.preprocess(
    emptyToUndefined,
    z
      .url()
      .transform((url) => url.replace(/\/+$/, ''))
      .optional(),
  ),
  /**
   * Bucket das fotos e vídeos do diário (PET-12). Usa a mesma conta e as mesmas chaves do R2 acima
   * (R2_ENDPOINT, R2_ACCESS_KEY_ID e R2_SECRET_ACCESS_KEY); só o bucket e o endereço público mudam.
   * Sem estas duas, o envio de mídia responde 503.
   */
  R2_MEDIA_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  R2_MEDIA_PUBLIC_URL: z.preprocess(
    emptyToUndefined,
    z
      .url()
      .transform((url) => url.replace(/\/+$/, ''))
      .optional(),
  ),
  /**
   * Chave do serviço de transcrição dos áudios do diário (PET-234). É cadastrada pela We Tech,
   * fora do chat, no ambiente do servidor; nunca aparece em tela, log ou resposta. Sem ela, o
   * recurso fica indisponível e o áudio só é guardado.
   */
  TRANSCRIPTION_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /**
   * Bucket PRIVADO de pets e diário (PET-21), com a foto do pet (PET-35). Mesma conta e mesmas
   * chaves do R2 acima; nada é público, a leitura é por link assinado. Sem esta variável, o envio
   * de foto do pet responde 503.
   */
  R2_PRIVATE_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /**
   * Push do app do tutor (web-push). A chave pública vai no env; a chave privada vem do cofre
   * de segredos (OpenBao), nunca do repositório. Sem as duas, o push fica desligado com um
   * aviso no log: a central segue por e-mail.
   */
  VAPID_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  VAPID_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /** Identidade VAPID (mailto: ou https:). Vazio = o e-mail de MAIL_FROM. */
  VAPID_SUBJECT: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/, 'use mailto:email ou https://endereco')
      .optional(),
  ),
  /**
   * Agente de modelo do atendimento "Fale com a creche" (PET-14). Adaptador genérico de API de
   * modelo por token: URL e chave andam juntas e vêm do cofre (OpenBao), nunca do repositório.
   * Sem as duas, o agente é pulado: o tutor recebe o acuse fixo e a mensagem vai para a fila.
   */
  SUPPORT_AGENT_API_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  SUPPORT_AGENT_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /** Nome do modelo no provedor; padrão do adaptador quando vazio. */
  SUPPORT_AGENT_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /**
   * Agente de IA do portal do tutor (PET-36), pela API da Anthropic. A chave vem do cofre
   * (OpenBao), só no servidor. Sem ela o chat responde mensagem amigável de indisponível.
   */
  ANTHROPIC_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  ANTHROPIC_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  /**
   * Blocos de dado do tutor que podem ir ao provedor (lista separada por vírgula):
   * pets, vaccines, upcoming, services, hours. E-mail e telefone nunca estão na lista.
   */
  ASSISTANT_CONTEXT_FIELDS: z
    .string()
    .default('pets,vaccines,upcoming,services,hours')
    .transform((value) => value.split(',').map((f) => f.trim()).filter(Boolean))
    .pipe(z.array(z.enum(['pets', 'vaccines', 'upcoming', 'services', 'hours']))),
});

const R2_KEYS = [
  'R2_ENDPOINT',
  'R2_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PUBLIC_URL',
] as const;

export type Env = z.infer<typeof envSchema>;

export const ENV = Symbol('ENV');

/** Valida o ambiente. A mensagem de erro lista só os NOMES das variáveis, nunca os valores. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Ambiente inválido: ${problems}`);
  }
  // O R2 vale com todas as variáveis ou com nenhuma: metade configurada é erro de deploy.
  const missing = R2_KEYS.filter((key) => !result.data[key]);
  if (missing.length > 0 && missing.length < R2_KEYS.length) {
    throw new Error(`Ambiente inválido: faltam ${missing.join(', ')} para o R2`);
  }
  // O bucket de mídia também vale com as duas variáveis ou nenhuma, e precisa das chaves da conta.
  const mediaMissing = (['R2_MEDIA_BUCKET', 'R2_MEDIA_PUBLIC_URL'] as const).filter(
    (key) => !result.data[key],
  );
  if (mediaMissing.length === 1) {
    throw new Error(`Ambiente inválido: faltam ${mediaMissing.join(', ')} para o R2 de mídia`);
  }
  if (mediaMissing.length === 0) {
    const account = (['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const).filter(
      (key) => !result.data[key],
    );
    if (account.length > 0) {
      throw new Error(`Ambiente inválido: faltam ${account.join(', ')} para o R2 de mídia`);
    }
  }
  // O bucket privado precisa das chaves da conta do R2.
  if (result.data.R2_PRIVATE_BUCKET) {
    const account = (['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const).filter(
      (key) => !result.data[key],
    );
    if (account.length > 0) {
      throw new Error(`Ambiente inválido: faltam ${account.join(', ')} para o R2 privado`);
    }
  }
  // O agente de atendimento vale com a URL e a chave juntas ou sem nenhuma: só a chave não liga nada.
  const agentMissing = (['SUPPORT_AGENT_API_URL', 'SUPPORT_AGENT_API_KEY'] as const).filter(
    (key) => !result.data[key],
  );
  if (agentMissing.length === 1) {
    throw new Error(
      `Ambiente inválido: faltam ${agentMissing.join(', ')} para o agente de atendimento`,
    );
  }
  return result.data;
}

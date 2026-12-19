import { z } from 'zod';

import { optionalText } from './common.js';

/**
 * Marketing (PET-16): a creche monta posts a partir de modelos prontos (aviso, criativo, momento
 * da creche), com a marca da creche, e exporta a arte e o texto para postar no Instagram ou
 * agenda a exportação. Sem IA e sem chamada à Meta na V1: nada é publicado pelo sistema.
 */
export const POST_TYPES = ['aviso', 'criativo', 'momento'] as const;
export type PostType = (typeof POST_TYPES)[number];

export const POST_TYPE_SCHEMA = z.enum(POST_TYPES);

export const POST_TYPES_LIST: readonly { type: PostType; name: string }[] = [
  { type: 'aviso', name: 'Aviso' },
  { type: 'criativo', name: 'Criativo' },
  { type: 'momento', name: 'Momento da creche' },
];

/** Estados do post. O agendado vira "pronto para publicar" no horário (sem integração Meta). */
export const POST_STATUSES = ['rascunho', 'agendado', 'pronto', 'publicado'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const POST_STATUS_SCHEMA = z.enum(POST_STATUSES);

/** Arte do post em formato quadrado, pronta para o Instagram (1080×1080). */
export const POST_ART_SIZE = 1080;

/** Lado maior da foto enviada para o post (menor que a arte: a arte é quem monta tudo). */
export const MARKETING_PHOTO_MAX_SIDE = 1600;

/** Lembrete de consentimento de imagem; a creche pode trocar o texto. */
export const DEFAULT_MARKETING_CONSENT =
  'A foto tem pessoas? Confirme que tem autorização do tutor.';

/** Campos que a creche edita no post (a montagem só sai do tipo do post). */
export const marketingPostInputSchema = z.object({
  headline: optionalText(60),
  text: optionalText(300),
  caption: optionalText(2200),
  consentNote: optionalText(300).default(DEFAULT_MARKETING_CONSENT),
});
export type MarketingPostInput = z.infer<typeof marketingPostInputSchema>;
export type MarketingPostInputRaw = z.input<typeof marketingPostInputSchema>;

export const marketingPostCreateSchema = z.object({
  type: POST_TYPE_SCHEMA,
  ...marketingPostInputSchema.shape,
});
export type MarketingPostCreate = z.infer<typeof marketingPostCreateSchema>;

/** O que a tela envia ao montar: só o tipo é obrigatório; o resto sai do modelo. */
export type MarketingPostCreateInput = {
  type: PostType;
  headline?: string;
  text?: string;
  caption?: string;
  consentNote?: string;
};

/**
 * Editar um post já montado. O tipo não muda: a arte é do modelo do post. O lembrete de
 * consentimento é da creche e entra aqui pelo nome `consentNote`.
 */
const EDITABLE_FIELDS = ['headline', 'text', 'caption', 'consentNote'] as const;

/**
 * Em Zod 4, `partial()` deixa a chave "presente" com valor `undefined` e um `refine` depois do
 * `partial()` não barra o `{}`. Por isso a checagem "mudou alguma coisa" vem antes de virar
 * opcional: os campos são `undefined` quando não vieram no corpo.
 */
export const marketingPostUpdateSchema = z
  .object({
    headline: z.string().trim().max(60).optional(),
    text: z.string().trim().max(300).optional(),
    caption: z.string().trim().max(2200).optional(),
    consentNote: z.string().trim().max(300).optional(),
  })
  .refine(
    (v) => EDITABLE_FIELDS.some((field) => v[field] !== undefined),
    'Envie ao menos um campo para mudar',
  );
export type MarketingPostUpdate = z.infer<typeof marketingPostUpdateSchema>;

/**
 * Agendar é confirmar o preview com hora: a API confere que o preview foi visto (e que o post
 * ainda é igual ao que foi visto) antes de marcar a hora.
 */
export const marketingScheduleSchema = z.object({
  /** carimbo do preview que a pessoa confirmou (ver `previewToken`); o token é um JWT curto. */
  preview: z.string().min(16).max(2048),
  /** Hora da publicação no fuso da creche (AAAA-MM-DDTHH:MM). */
  scheduledAt: z.iso.datetime({ offset: true }),
});
export type MarketingSchedule = z.infer<typeof marketingScheduleSchema>;

/**
 * Um post montado. `artUrl` é a arte já gerada (null até a primeira geração); `previewToken`
 * carimba a versão vista na tela (o agendamento exige ter visto a versão atual).
 */
export const marketingPostSchema = z.object({
  id: z.uuid(),
  type: POST_TYPE_SCHEMA,
  typeLabel: z.string(),
  status: POST_STATUS_SCHEMA,
  headline: z.string(),
  text: z.string(),
  caption: z.string(),
  consentNote: z.string(),
  photoUrl: z.string().nullable(),
  artUrl: z.string().nullable(),
  previewToken: z.string(),
  scheduledAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type MarketingPost = z.infer<typeof marketingPostSchema>;

/** Lista: posts + a fila de agendados (com hora) + quantos estão prontos para publicar. */
export const marketingListSchema = z.object({
  posts: z.array(marketingPostSchema),
  scheduled: z.array(z.uuid()),
  readyCount: z.number().int().min(0),
});
export type MarketingList = z.infer<typeof marketingListSchema>;

/**
 * Quando a foto pode ser usada. Sem bucket de mídia, a montagem funciona sem foto; com
 * bucket, a API recusa foto de fora da pasta da loja (`shops/{shopId}/marketing/`).
 */
export const marketingPhotoSchema = z.object({
  enabled: z.boolean(),
  allowedPrefix: z.string(),
});
export type MarketingPhotoPolicy = z.infer<typeof marketingPhotoSchema>;
import { z } from 'zod';

import type { DiaryOrigin } from './instagram.js';

/**
 * Fotos e vídeos do pet (PET-12): a creche sobe as mídias do dia, marca os pets e o tutor vê no portal.
 * Os limites abaixo são os padrões; cada creche pode ter os seus (tabela de configuração por loja).
 */
const MEGABYTE = 1024 * 1024;

export const DIARY_DEFAULT_LIMITS = {
  maxPhotoBytes: 10 * MEGABYTE,
  maxVideoBytes: 100 * MEGABYTE,
  maxPerPost: 5,
} as const;

/** Teto técnico do envio, acima de qualquer configuração por loja. */
export const DIARY_HARD_MAX_FILE_BYTES = 500 * MEGABYTE;
export const DIARY_HARD_MAX_FILES = 20;

export const DIARY_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const DIARY_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export const DIARY_MEDIA_KINDS = ['foto', 'video'] as const;
export type DiaryMediaKind = (typeof DIARY_MEDIA_KINDS)[number];

export type DiaryLimits = { maxPhotoBytes: number; maxVideoBytes: number; maxPerPost: number };

/** Campos de texto do envio (o multipart manda tudo como texto; petIds vem como lista JSON). */
/** Query de GET /diary: filtra o mural por um pet. */
export const diaryPetQuerySchema = z.object({ petId: z.uuid().optional() });

/** Resposta de DELETE /diary/:id/pets/:petId: se o post foi apagado por ficar sem pets. */
export type DiaryUntagResult = { postDeleted: boolean };

/** Momento do dia em que o post foi feito (PET-232). Vazio = "relato do dia". */
export const DIARY_MOMENTS = ['passeio', 'esteira', 'almoco', 'descanso'] as const;
export const diaryMomentSchema = z.enum(DIARY_MOMENTS, {
  error: 'Momento inválido. Escolha passeio, esteira, almoço ou descanso, ou deixe em branco',
});
export type DiaryMoment = z.infer<typeof diaryMomentSchema>;

/** Rótulo de cada momento, igual na API e no app. */
export const DIARY_MOMENT_LABELS: Record<DiaryMoment, string> = {
  passeio: 'Passeio',
  esteira: 'Esteira',
  almoco: 'Almoço',
  descanso: 'Descanso',
};

export const diaryPostInputSchema = z.object({
  petIds: z.array(z.uuid()).min(1, 'Marque pelo menos um pet').max(30),
  caption: z.string().trim().max(300).default(''),
  /** Momento do dia (PET-233); vazio = relato do dia. */
  moment: diaryMomentSchema.nullish().transform((m) => m ?? null),
});
export type DiaryPostInput = z.output<typeof diaryPostInputSchema>;

export type DiaryMedia = {
  id: string;
  kind: DiaryMediaKind;
  url: string;
  contentType: string;
  sizeBytes: number;
};

/** `species` e `breed` servem ao rosto do pet na etiqueta (PET-148). */
export type DiaryPostPet = { id: string; name: string; species?: string; breed?: string };

/**
 * Post como a creche vê: com todos os pets marcados e quem subiu. `origin` é a origem do post
 * (PET-13): "manual" quando a creche subiu, "instagram" quando veio da fila do Instagram.
 */
export type DiaryPost = {
  id: string;
  /** Dia do diário (AAAA-MM-DD, fuso da loja). */
  day: string;
  caption: string;
  createdAt: string;
  author: string;
  /** Origem do post: subido pela creche ou importado do Instagram. */
  origin: DiaryOrigin;
  /** Momento do dia (PET-233); null = relato do dia. */
  moment: DiaryMoment | null;
  pets: DiaryPostPet[];
  media: DiaryMedia[];
};

/** Post como o tutor vê: só os pets dele. */
export type TutorDiaryPost = {
  id: string;
  day: string;
  caption: string;
  createdAt: string;
  /** Origem do post (PET-13): manual ou instagram. */
  origin: DiaryOrigin;
  pets: DiaryPostPet[];
  media: DiaryMedia[];
};

export type DiarySettings = { limits: DiaryLimits; available: boolean };

/** Texto do limite, igual na API e no app: 10 MB, 1,5 MB. */
export const formatBytes = (bytes: number): string =>
  bytes % MEGABYTE === 0
    ? `${bytes / MEGABYTE} MB`
    : `${(bytes / MEGABYTE).toFixed(1).replace('.', ',')} MB`;

/**
 * Confere quantidade e tamanho dos arquivos contra os limites da creche. Devolve a primeira
 * mensagem de recusa (em português, com o limite), ou null se tudo cabe. A API e o app usam a mesma.
 */
export function checkDiaryLimits(
  files: { size: number; contentType: string }[],
  limits: DiaryLimits,
): string | null {
  if (files.length === 0) return 'Envie pelo menos uma foto ou vídeo';
  if (files.length > limits.maxPerPost) {
    return `Cada post pode ter no máximo ${limits.maxPerPost} mídias`;
  }
  for (const file of files) {
    const kind = diaryKindOf(file.contentType);
    if (!kind) return 'Só fotos (JPG, PNG, WebP ou GIF) e vídeos (MP4, MOV ou WebM) são aceitos';
    if (kind === 'foto' && file.size > limits.maxPhotoBytes) {
      return `Cada foto pode ter no máximo ${formatBytes(limits.maxPhotoBytes)}`;
    }
    if (kind === 'video' && file.size > limits.maxVideoBytes) {
      return `Cada vídeo pode ter no máximo ${formatBytes(limits.maxVideoBytes)}`;
    }
  }
  return null;
}

/** Tipo da mídia pelo content-type, ou null se não for aceito. */
export const diaryKindOf = (contentType: string): DiaryMediaKind | null =>
  (DIARY_PHOTO_TYPES as readonly string[]).includes(contentType)
    ? 'foto'
    : (DIARY_VIDEO_TYPES as readonly string[]).includes(contentType)
      ? 'video'
      : null;

/** Query de GET /tutor/diary/day: o pet é obrigatório; sem `day`, vale hoje (fuso da creche). */
export const tutorDayQuerySchema = z.object({
  petId: z.uuid(),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Dia no formato AAAA-MM-DD')
    .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), 'Dia inválido')
    .optional(),
});

const isoOrNull = z.iso.datetime().nullable();

/** Post do dia aberto: o post do tutor com o momento (null = relato do dia). */
export const tutorDayPostSchema = z.object({
  id: z.uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  caption: z.string(),
  createdAt: z.iso.datetime(),
  origin: z.enum(['manual', 'instagram']),
  pets: z.array(z.object({ id: z.uuid(), name: z.string(), species: z.string().optional(), breed: z.string().optional() })),
  media: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(DIARY_MEDIA_KINDS),
      url: z.string(),
      contentType: z.string(),
      sizeBytes: z.number().int(),
    }),
  ),
  moment: diaryMomentSchema.nullable(),
});
export type TutorDayPost = z.infer<typeof tutorDayPostSchema>;

/** Faixa de estado do atendimento do dia: horário ISO ou null (etapa pendente). */
export const tutorDayStatusSchema = z.object({ arrivedAt: isoOrNull, readyAt: isoOrNull, departedAt: isoOrNull });
export type TutorDayStatus = z.infer<typeof tutorDayStatusSchema>;

/** Resposta de GET /tutor/diary/day. Dia sem post volta `posts: []`, nunca erro. */
export const tutorPetDaySchema = z.object({
  petId: z.uuid(),
  /** Dia (AAAA-MM-DD, fuso da creche). */
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: tutorDayStatusSchema,
  posts: z.array(tutorDayPostSchema),
});
export type TutorPetDay = z.infer<typeof tutorPetDaySchema>;

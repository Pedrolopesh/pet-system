import { z } from 'zod';

import type { AppointmentStatus } from './agenda.js';
import type { ShopBrand } from './brand.js';
import { optionalText } from './common.js';
import { BUSINESS_TYPES } from './saas.js';

/**
 * Nomes que já são rota do app (ou do visual padrão): nunca viram endereço de loja, porque
 * `/<loja>/entrar` e os caminhos `/app`, `/api` etc. se confundiriam.
 */
export const RESERVED_SLUGS = [
  'app',
  'api',
  'entrar',
  'agendar',
  'portal',
  '_next',
  'default',
] as const;

export function isReservedSlug(slug: string): boolean {
  return (RESERVED_SLUGS as readonly string[]).includes(slug.trim().toLowerCase());
}

/** Endereço público da loja: letras minúsculas, números e hífen. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/,
    'use de 3 a 40 letras minúsculas, números e hífen',
  )
  .refine((s) => !isReservedSlug(s), 'esse nome é reservado, escolha outro');

/** Gera um endereço a partir do nome ("Pet Shop Patas & Cia" → "pet-shop-patas-cia"). */
export function slugify(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34)
    .replace(/-+$/g, '');
  return s.length >= 3 && !isReservedSlug(s) ? s : `loja-${s || 'pet'}`;
}

export const bookingSettingsSchema = z.object({
  slug: slugSchema.optional(),
  bookingEnabled: z.boolean().optional(),
  bookingNoticeHours: z.number().int().min(0).max(72).optional(),
  cancelNoticeHours: z.number().int().min(0).max(72).optional(),
  bookingWindowDays: z.number().int().min(1).max(90).optional(),
});
export type BookingSettings = z.infer<typeof bookingSettingsSchema>;

export type PublicService = { id: string; name: string; price: number; durationMinutes: number };

/** Marca da loja para a tela de entrada (/<loja>/entrar): só o necessário, sem depender do agendamento online. */
export type PublicShopEntry = Pick<
  PublicShop,
  'name' | 'slug' | 'businessTypes' | 'logoUrl' | 'coverUrl' | 'brandColor' | 'brandBarColor' | 'brandAccentColor'
>;

export type PublicShop = {
  name: string;
  slug: string;
  businessTypes: (typeof BUSINESS_TYPES)[number][];
  opensAt: string;
  closesAt: string;
  bookingNoticeHours: number;
  cancelNoticeHours: number;
  bookingWindowDays: number;
  isDemo: boolean;
  services: PublicService[];
} & ShopBrand;

export const slotsQuerySchema = z.object({
  serviceId: z.uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type Slots = { day: string; slots: string[] };

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const tutorCodeRequestSchema = z.object({ email });
/** Resposta de POST /public/shops/:slug/code: o código foi enviado por e-mail. */
export type CodeRequested = { ok: true };

/** Query de GET /tutor/diary: filtra o diário por um pet. */
export const tutorDiaryQuerySchema = z.object({ petId: z.uuid().optional() });

export const tutorCodeVerifySchema = z.object({
  email,
  code: z.string().regex(/^\d{6}$/, 'código de 6 dígitos'),
});

const species = z.enum(['cao', 'gato', 'outro']);
export const tutorPetSchema = z.object({
  name: z.string().trim().min(1).max(40),
  species,
  breed: z.string().trim().max(40).default(''),
});
export const tutorProfileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => /^\d{10,11}$/.test(v), 'telefone com DDD, 10 ou 11 dígitos'),
  /** Endereço de busca do tutor (PET-193); vazio é permitido. */
  pickupAddress: optionalText(200).optional(),
  pet: tutorPetSchema,
});
export type TutorProfileInput = z.input<typeof tutorProfileSchema>;

/** Edição do endereço de busca do tutor no portal (PET-193): só o do tutor, nunca por pet. */
export const tutorPickupSchema = z.object({
  pickupAddress: optionalText(200),
});
export type TutorPickupInput = z.input<typeof tutorPickupSchema>;

export const tutorBookingSchema = z.object({
  petId: z.uuid(),
  serviceId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }),
  notes: z.string().trim().max(300).default(''),
  /** Ocupa 1 lugar de transporte no dia. */
  withTransport: z.boolean().default(false),
  /** O tutor não encaixa acima do limite: true é recusado com 403. */
  confirmOverCapacity: z.boolean().default(false),
  /** Acima do limite do mensal: o tutor aceitou a diária avulsa. */
  single: z.boolean().default(false),
});
export type TutorBookingInput = z.input<typeof tutorBookingSchema>;

export type TutorSession = {
  token: string;
  expiresIn: number;
  /** false quando o e-mail ainda não é cliente da loja: falta completar o cadastro. */
  registered: boolean;
};

/** Aviso que a loja mandou aos tutores. `day` (opcional) aponta para um dia da agenda. */
export const noticeInputSchema = z.object({
  text: z.string().trim().min(1).max(300),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type NoticeInput = z.infer<typeof noticeInputSchema>;
export type TutorNotice = {
  id: string;
  text: string;
  day: string | null;
  author: string;
  sentAt: string;
};

export type TutorServiceKind = 'creche' | 'hotel' | 'banho';

/** Qual serviço o card mostra: ocupa vaga é creche ou hotel (van não); fora da vaga, só o executado por banho. */
export const serviceKindOf = (s: {
  serviceLine: string;
  occupiesSlot: boolean;
  performerRole: string | null;
}): TutorServiceKind | null =>
  s.occupiesSlot
    ? s.serviceLine === 'hospedagem'
      ? 'hotel'
      : s.serviceLine === 'transporte'
        ? null
        : 'creche'
    : s.performerRole === 'banho'
      ? 'banho'
      : null;

export type TutorAppointment = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  service: string;
  pet: { id: string; name: string };
  professional: string | null;
  price: number;
  /** Ainda dá para cancelar pelo portal (antes do prazo da loja). */
  cancellable: boolean;
  /** Serviço do card (creche, hotel ou banho); null para van e consulta. Calculado na API. */
  serviceKind: TutorServiceKind | null;
  /** Início e fim do atendimento (hora do servidor) e a foto do pet pronto, por link de 10 minutos. */
  startedAt?: string | null;
  readyAt?: string | null;
  photoUrl?: string | null;
};

/** Link novo (10 minutos) da foto de um atendimento do tutor. */
export type TutorAppointmentPhoto = { photoUrl: string };

export type TutorMe = {
  shop: PublicShop;
  /** `pickupAddress` é o endereço de busca do tutor (PET-193); o portal edita só ele. */
  client: { id: string; name: string; phone: string; email: string; pickupAddress: string };
  pets: {
    id: string;
    name: string;
    species: 'cao' | 'gato' | 'outro';
    breed: string;
    /** Endereço próprio do pet; null quando usa o endereço do tutor. */
    pickupAddress: string | null;
    /** Link assinado e temporário (até 1 h) da foto; null quando o pet não tem foto. */
    photoUrl: string | null;
    vaccines: { vaccine: string; appliedAt: string; nextDoseAt: string | null; overdue: boolean }[];
  }[];
  upcoming: TutorAppointment[];
  past: TutorAppointment[];
  notices: TutorNotice[];
};

import { z } from 'zod';

import { requiredText } from './common.js';

/**
 * Central de notificações da creche (PET-15): o que espera resposta do dono e do gerente.
 * São três abas fixas; a do Instagram fica em "aguardando aprovação da Meta" até a PET-18.
 */
export const NOTIFICATION_CHANNELS = ['portal', 'email', 'instagram'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);

/** Rótulos e selos das abas. O selo da aba do Instagram vem fixo: não há chamada à Meta na V1. */
export const NOTIFICATION_TABS: Record<NotificationChannel, { label: string; badge?: string }> = {
  portal: { label: 'Atendimento do portal' },
  email: { label: 'E-mails de tutores' },
  instagram: { label: 'Instagram', badge: 'Aguardando aprovação da Meta' },
};

export const NOTIFICATION_ITEM_STATUSES = ['pendente', 'respondida'] as const;
export type NotificationItemStatus = (typeof NOTIFICATION_ITEM_STATUSES)[number];

/**
 * Item da pendência. Nunca carrega corpo de e-mail: só assunto e quem enviou,
 * e em hipótese alguma um código de login (regra do card PET-15).
 */
export const notificationItemSchema = z.object({
  id: z.uuid(),
  channel: notificationChannelSchema,
  status: z.enum(NOTIFICATION_ITEM_STATUSES),
  subject: z.string(),
  /** E-mail de quem enviou (só na aba de e-mails); null quando o item vem de outro canal. */
  fromEmail: z.string().nullable(),
  /** Cliente da creche ligado ao item; null quando o remetente não é cliente cadastrado. */
  clientId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  resolvedAt: z.iso.datetime().nullable(),
});
export type NotificationItem = z.infer<typeof notificationItemSchema>;

export const notificationTabSchema = z.object({
  channel: notificationChannelSchema,
  label: z.string(),
  badge: z.string().nullable(),
  pending: z.number().int().min(0),
});
export type NotificationTab = z.infer<typeof notificationTabSchema>;

/** Query de GET /notifications: filtra a central por canal. */
export const notificationListQuerySchema = z.object({
  channel: notificationChannelSchema.optional(),
});

export const notificationListSchema = z.object({
  items: z.array(notificationItemSchema),
  tabs: z.array(notificationTabSchema),
});
export type NotificationList = z.infer<typeof notificationListSchema>;

/**
 * Catálogo de eventos nomeados da central (contrato entre cards; sem @nestjs/event-emitter).
 * - "e-mail recebido de tutor": PET-14b cria o item pendente na aba de e-mails.
 * - "resposta enviada": portal e e-mail tiram o item da pendência, sem marcação manual.
 */
export const NOTIFICATION_EVENTS = {
  TUTOR_EMAIL_RECEIVED: 'e-mail recebido de tutor',
  RESPONSE_SENT: 'resposta enviada',
  /** O post agendado do PET-16 chegou na hora: está pronto para a creche exportar. */
  READY_POST: 'post pronto para publicar',
} as const;
export type NotificationEventName = (typeof NOTIFICATION_EVENTS)[keyof typeof NOTIFICATION_EVENTS];

/**
 * Chamada do PET-16 ao serviço de itens: o post agendado chegou na hora e virou
 * "pronto para publicar". Aparece na aba do Instagram (a que espera aprovação da Meta) para a
 * creche exportar. Nada é publicado pelo sistema.
 */
export const readyPostSchema = z.object({
  shopId: z.uuid(),
  postId: z.uuid(),
  headline: requiredText(60),
  readyAt: z.iso.datetime({ offset: true }),
});
export type ReadyPost = z.infer<typeof readyPostSchema>;

/** Chamada do PET-14b ao serviço de itens, dentro do processo do API. */
export const tutorEmailReceivedSchema = z.object({
  shopId: z.uuid(),
  /** Cliente da creche correspondente ao remetente, quando existir. */
  clientId: z.uuid().nullable().optional(),
  from: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  subject: requiredText(120),
  receivedAt: z.iso.datetime({ offset: true }),
});
export type TutorEmailReceived = z.infer<typeof tutorEmailReceivedSchema>;

/** Evento "resposta enviada": tira da pendência os itens do canal para o cliente. */
export const responseSentSchema = z.object({
  shopId: z.uuid(),
  channel: notificationChannelSchema,
  clientId: z.uuid(),
});
export type ResponseSent = z.infer<typeof responseSentSchema>;

/** Chave pública VAPID servida ao app do tutor (a inscrição de push é do card do PWA). */
export const pushKeySchema = z.object({ publicKey: z.string() });
export type PushKey = z.infer<typeof pushKeySchema>;

/**
 * Inscrição de push do tutor (PET-206), como o navegador entrega em `subscription.toJSON()`.
 * `expirationTime` pode vir nulo; o endpoint é a identidade do aparelho.
 */
export const pushSubscribeSchema = z.object({
  endpoint: z.url().max(2048),
  keys: z.object({
    p256dh: z.string().trim().min(1).max(255),
    auth: z.string().trim().min(1).max(255),
  }),
  expirationTime: z.number().int().nonnegative().nullable().optional(),
});
export type PushSubscribeInput = z.infer<typeof pushSubscribeSchema>;

/** Cancelar a inscrição de um aparelho: por endpoint. */
export const pushUnsubscribeSchema = z.object({ endpoint: z.url().max(2048) });
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeSchema>;

export const pushSubscriptionViewSchema = z.object({
  id: z.string(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth: z.string(),
  expirationTime: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PushSubscriptionView = z.infer<typeof pushSubscriptionViewSchema>;
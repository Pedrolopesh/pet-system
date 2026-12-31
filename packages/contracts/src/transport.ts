import { z } from 'zod';

import { daySchema } from './capacity.js';

/**
 * Transporte do dia (PET-191): endereço de busca, papel de motorista, configuração por loja
 * e rota do dia com previsão por pet. A tela do motorista vem depois; aqui fica a base.
 */

export const TRANSPORT_LEGS = ['ida', 'volta'] as const;
export const transportLegSchema = z.enum(TRANSPORT_LEGS);
export type TransportLeg = z.infer<typeof transportLegSchema>;

export const TRANSPORT_STOP_STATUSES = ['pendente', 'peguei', 'entreguei', 'pulada'] as const;
export const transportStopStatusSchema = z.enum(TRANSPORT_STOP_STATUSES);
export type TransportStopStatus = z.infer<typeof transportStopStatusSchema>;

/** Quem pode mudar a ordem da rota (PET-192): papéis da loja, incluindo o motorista. */
export const TRANSPORT_ORDER_ROLES = ['dono', 'gerente', 'motorista'] as const;
export const transportOrderRoleSchema = z.enum(TRANSPORT_ORDER_ROLES);
export type TransportOrderRole = z.infer<typeof transportOrderRoleSchema>;

/** Padrões da configuração (PET-192): busca 7h-8h, entrega 15h-17h, 8 min por parada. */
export const TRANSPORT_DEFAULTS = {
  pickupStart: '07:00',
  pickupEnd: '08:00',
  returnStart: '15:00',
  returnEnd: '17:00',
  minutesPerStop: 8,
  warnStops: 2,
  lateMinutes: 15,
  orderRoles: ['dono', 'gerente', 'motorista'],
  emailWithoutPush: true,
  goEarly: true,
} as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'horário HH:MM');

export const transportSettingsSchema = z
  .object({
    pickupStart: hhmm,
    pickupEnd: hhmm,
    returnStart: hhmm,
    returnEnd: hhmm,
    minutesPerStop: z.number().int().min(1).max(120),
    warnStops: z.number().int().min(1).max(20),
    lateMinutes: z.number().int().min(0).max(120),
    orderRoles: z.array(transportOrderRoleSchema).min(1).max(3),
    emailWithoutPush: z.boolean(),
    goEarly: z.boolean(),
  })
  .partial()
  .refine((s) => !s.pickupStart || !s.pickupEnd || s.pickupStart < s.pickupEnd, {
    path: ['pickupEnd'],
    message: 'o fim da ida precisa ser depois do início',
  })
  .refine((s) => !s.returnStart || !s.returnEnd || s.returnStart < s.returnEnd, {
    path: ['returnEnd'],
    message: 'o fim da volta precisa ser depois do início',
  });
export type TransportSettingsInput = z.infer<typeof transportSettingsSchema>;

export type TransportSettings = {
  pickupStart: string;
  pickupEnd: string;
  returnStart: string;
  returnEnd: string;
  minutesPerStop: number;
  warnStops: number;
  lateMinutes: number;
  orderRoles: TransportOrderRole[];
  emailWithoutPush: boolean;
  /** "Ir antes" (PET-196): o motorista pode marcar fora da ordem. Desligado, a ordem é travada. */
  goEarly: boolean;
};

/** Rota do dia: uma perna (ida ou volta) de uma loja num dia. */
export const transportRouteQuerySchema = z.object({
  day: daySchema,
  leg: transportLegSchema,
});
export type TransportRouteQuery = z.infer<typeof transportRouteQuerySchema>;

/** Marcar uma parada: na ida, peguei ou pulada; na volta, entreguei ou pulada. */
export const SKIP_REASON_MAX = 300;
export const transportStopMarkSchema = z
  .object({
    status: z.enum(['peguei', 'entreguei', 'pulada']),
    /** Motivo em texto livre; obrigatório ao pular (PET-196). */
    reason: z.string().trim().max(SKIP_REASON_MAX).optional(),
  })
  .refine((m) => m.status !== 'pulada' || !!m.reason, {
    path: ['reason'],
    message: 'diga o motivo de pular a parada',
  });

/** "Saí da creche": só grava a hora da saída da perna (PET-196). */
export const transportDepartureSchema = z.object({ leg: transportLegSchema });
export type TransportDepartureInput = z.infer<typeof transportDepartureSchema>;

/** Estado do carro de um atendimento com transporte (PET-197), separado do status do atendimento. */
export const CAR_STATES = ['aguardando', 'saiu', 'pegou', 'entregou'] as const;
export const carStateSchema = z.enum(CAR_STATES);
export type CarState = z.infer<typeof carStateSchema>;

/** A equipe avança o estado do carro na agenda: saiu, pegou ou entregou. */
export const carStateInputSchema = z.object({ state: z.enum(['saiu', 'pegou', 'entregou']) });
export type CarStateInput = z.infer<typeof carStateInputSchema>;

/** Ajuste da previsão de busca e de entrega na agenda (ISO). */
export const carForecastInputSchema = z
  .object({
    pickupForecastAt: z.iso.datetime({ offset: true }),
    dropoffForecastAt: z.iso.datetime({ offset: true }),
  })
  .partial()
  .refine((v) => v.pickupForecastAt || v.dropoffForecastAt, { message: 'informe uma previsão' });
export type CarForecastInput = z.infer<typeof carForecastInputSchema>;

export const TRANSPORT_NOTICE_KINDS = ['carro_saiu', 'faltam_paradas', 'atraso'] as const;
export type TransportNoticeKind = (typeof TRANSPORT_NOTICE_KINDS)[number];

/** Estado do carro de um atendimento, como a agenda e o portal do tutor mostram. */
export type CarStatus = {
  appointmentId: string;
  petName: string;
  carState: CarState;
  /** Previsão de busca (a ajustada, ou o início do atendimento). */
  pickupForecastAt: string;
  /** Previsão de entrega (a ajustada, ou o fim do atendimento). */
  dropoffForecastAt: string;
  carLeftAt: string | null;
  carPickedAt: string | null;
  carDroppedAt: string | null;
  /** Paradas do dia antes desta que o carro ainda não pegou (sem cancelado e sem faltou). */
  stopsBefore: number;
  /** Atraso em minutos contra a previsão, quando passa do limite da creche; senão null. */
  lateMinutes: number | null;
};
export type TransportStopMark = z.infer<typeof transportStopMarkSchema>;

/** Reordenar a rota: os ids das paradas, na ordem nova (todos os da rota, sem repetir). */
export const transportRouteReorderSchema = z.object({
  day: daySchema,
  leg: transportLegSchema,
  stopIds: z.array(z.uuid()).min(1).max(200),
});
export type TransportRouteReorder = z.infer<typeof transportRouteReorderSchema>;

export type TransportStop = {
  id: string;
  appointmentId: string;
  position: number;
  status: TransportStopStatus;
  /** Espécie do pet (cão, gato ou outro): a ilustração da parada sai só dela. */
  species: 'cao' | 'gato' | 'outro';
  /** Endereço de busca resolvido: o do pet, quando preenchido; senão, o do tutor. */
  address: string;
  petName: string;
  clientName: string;
  /** Previsão da parada (ISO). Null na parada pulada: sem hora real, não se inventa. */
  estimatedAt: string | null;
  /** Hora real gravada ao marcar peguei/entreguei; null nas pendentes e nas puladas. */
  actualAt: string | null;
  /** Motivo escrito ao pular a parada; null nas demais. */
  skipReason: string | null;
  /** Faltam poucas paradas (<= warnStops): a rota está acabando. */
  warn: boolean;
  /** A previsão corrigida passa do fim da janela em mais de lateMinutes. */
  late: boolean;
};

export type TransportRoute = {
  day: string;
  leg: TransportLeg;
  /** A ordem atual é a da sugestão (último dia com rota, senão cadastro do tutor). */
  suggested: boolean;
  /** Hora de "Saí da creche" nesta perna (só registro: não trava a rota nem é âncora). */
  departedAt: string | null;
  settings: TransportSettings;
  stops: TransportStop[];
};

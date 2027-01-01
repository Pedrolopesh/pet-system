import { z } from 'zod';

import type { ServiceLine } from './catalog.js';

export const APPOINTMENT_STATUSES = [
  'agendado',
  'confirmado',
  'em_atendimento',
  'pronto',
  'concluido',
  'cancelado',
  'faltou',
] as const;
export const appointmentStatusSchema = z.enum(APPOINTMENT_STATUSES);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

/** Status que ainda ocupam o horário do profissional. */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  'agendado',
  'confirmado',
  'em_atendimento',
  'pronto',
];
/** Status finais: não mudam mais. */
export const FINAL_STATUSES: AppointmentStatus[] = ['concluido', 'cancelado', 'faltou'];

/**
 * Status que contam como diária confirmada (PET-61). Está aqui uma vez só para o painel, a agenda
 * e o financeiro lerem a mesma lista em vez de cada um criar o próprio filtro. Quem desenha o
 * cartão de diárias conta `Appointment` com status nesta lista e linha de serviço de estadia.
 */
export const DIARIA_CONTADA: readonly AppointmentStatus[] = ['confirmado', 'em_atendimento', 'pronto', 'concluido'];

/** Próximos passos permitidos a partir de cada status (o fluxo do atendimento). */
export const NEXT_STATUS: Record<AppointmentStatus, AppointmentStatus[]> = {
  agendado: ['confirmado', 'em_atendimento', 'cancelado', 'faltou'],
  confirmado: ['em_atendimento', 'cancelado', 'faltou'],
  em_atendimento: ['pronto', 'concluido'],
  pronto: ['concluido'],
  concluido: [],
  cancelado: [],
  faltou: [],
};

export const canMove = (from: AppointmentStatus, to: AppointmentStatus): boolean =>
  NEXT_STATUS[from].includes(to);

/** Estadia mais longa aceita num atendimento com saída informada (hospedagem). */
export const MAX_STAY_DAYS = 90;

const endsAtOrDuration = {
  check: (a: { endsAt?: string | undefined; durationMinutes?: number | undefined }) =>
    !(a.endsAt && a.durationMinutes),
  issue: { path: ['endsAt'], message: 'informe a saída ou a duração, não as duas' },
};

export const appointmentInputSchema = z
  .object({
    clientId: z.uuid(),
    petId: z.uuid(),
    serviceId: z.uuid(),
    employeeId: z.uuid().nullable().default(null),
    startsAt: z.iso.datetime({ offset: true }),
    /** Sem duração, usa a padrão do serviço. */
    durationMinutes: z
      .number()
      .int()
      .min(10)
      .max(12 * 60)
      .optional(),
    /** Saída (hospedagem de vários dias). Não combina com a duração. */
    endsAt: z.iso.datetime({ offset: true }).optional(),
    notes: z.string().trim().max(500).default(''),
    /** Ocupa 1 lugar de transporte no dia (na hospedagem, na entrada e na saída). */
    withTransport: z.boolean().default(false),
    /** Confirmação do aviso de lotação: só dono e gerente encaixam acima do limite. */
    confirmOverCapacity: z.boolean().default(false),
    /** Acima do limite do mensal: confirma que o dia entra como diária avulsa (PET-76). */
    single: z.boolean().default(false),
  })
  .refine(endsAtOrDuration.check, endsAtOrDuration.issue);
export type AppointmentInput = z.input<typeof appointmentInputSchema>;

export const appointmentUpdateSchema = z
  .object({
    employeeId: z.uuid().nullable().optional(),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    durationMinutes: z
      .number()
      .int()
      .min(10)
      .max(12 * 60)
      .optional(),
    /** Saída (hospedagem de vários dias). Não combina com a duração. */
    endsAt: z.iso.datetime({ offset: true }).optional(),
    notes: z.string().trim().max(500).optional(),
    withTransport: z.boolean().optional(),
    /**
     * Confirmação do aviso de lotação: só dono e gerente encaixam acima do limite.
     * Ausente é como false (a rota aplica o padrão).
     */
    confirmOverCapacity: z.boolean().optional(),
    /** Remarcação para um dia acima do limite do mensal: aceita a diária avulsa (PET-76). */
    single: z.boolean().optional(),
  })
  .refine(endsAtOrDuration.check, endsAtOrDuration.issue);
export type AppointmentUpdate = z.input<typeof appointmentUpdateSchema>;

export const appointmentStatusInputSchema = z.object({ status: appointmentStatusSchema });

export const agendaQuerySchema = z.object({
  /** Dia local (YYYY-MM-DD). Com `days`, a partir dele. */
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.coerce.number().int().min(1).max(31).default(1),
  employeeId: z.uuid().optional(),
});

export type Appointment = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  price: number;
  notes: string;
  client: { id: string; name: string; phone: string };
  pet: { id: string; name: string; species: 'cao' | 'gato' | 'outro'; breed: string };
  /** A linha do serviço (PET-3) já vem da API; o painel da creche usa para contar diárias. */
  service: {
    id: string;
    name: string;
    serviceLine: ServiceLine;
    occupiesSlot: boolean;
    /** Serviço do card (mesma regra do portal), calculado na API; a tela não adivinha pelo nome. */
    serviceKind?: 'creche' | 'hotel' | 'banho' | null;
  };
  employee: { id: string; name: string } | null;
  saleId: string | null;
  /** Quando a entrada foi registrada (diária de creche/hotel); vazio enquanto o pet não entrou. */
  arrivedAt?: string | null;
  /** Feito pelo tutor no agendamento online. */
  source: 'balcao' | 'online';
  /** Ocupa lugar de transporte; o preço (centavos) vem do serviço de transporte na reserva. */
  withTransport: boolean;
  transportPrice: number | null;
  /** Encaixe acima do limite de vagas ou lugares: quem confirmou (usuário) e quando. */
  overCapacity: boolean;
  overCapacityBy: string | null;
  overCapacityAt: string | null;
  /** Hora em que o atendimento começou (servidor, ao mover para em andamento). */
  startedAt?: string | null;
  /** Hora em que ficou pronto (servidor, ao mover para pronto). */
  readyAt?: string | null;
  /** Foto do pet pronto por link assinado de 10 minutos; null sem foto. */
  photoUrl?: string | null;
};

/** Validade do link da foto do atendimento (PET-235): 10 minutos. */
export const APPOINTMENT_PHOTO_URL_TTL_SECONDS = 600;

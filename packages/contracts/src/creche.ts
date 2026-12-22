import { z } from 'zod';

import type { Usage } from './capacity.js';

/** Situação de um dia da creche no painel do dono. */
export type DaySituation = 'aberta' | 'lotada' | 'fechada' | 'so_hotel';

export type PainelDay = {
  day: string;
  daycare: Usage;
  boarding: Usage;
  /** Há van no dia (lugares cadastrados e o dia não é "sem transporte"). */
  transport: boolean;
  situation: DaySituation;
};

/** Um ponto que o dono precisa resolver (vacina vencida, dia lotado com espera etc.). */
export type PainelTask = {
  id: string;
  title: string;
  detail: string;
  /** Rótulo do botão e para onde ele leva (rota do painel). */
  action: string;
  href: string;
};

/** Painel da creche do dono (PET-24): hoje, próximos 7 dias e o que falta resolver. */
export type CrechePainel = {
  today: string;
  daycare: Usage;
  boarding: Usage;
  transport: { available: boolean; pets: number; seats: Usage };
  /** Próximo dia fechado ("sem creche") nos próximos 60 dias. */
  nextClosed: { day: string; note: string } | null;
  week: PainelDay[];
  tasks: PainelTask[];
  /** Nomes dos pets que fazem aniversário hoje. */
  birthdays: string[];
};

/* ---------- Hoje na creche: entrada e saída (PET-23) ---------- */

export type VaccineState = 'em_dia' | 'vence_em_breve' | 'vencida' | 'sem_registro';

/** Situação da carteira do pet para a entrada. `label` é o texto curto da etiqueta. */
export type VaccineStatus = {
  state: VaccineState;
  label: string;
  /** Vacina que causa o problema (a que venceu ou vence primeiro). */
  vaccine: string | null;
  /** Data (AAAA-MM-DD) do vencimento dessa vacina. */
  dueDay: string | null;
  /** Dias até vencer (negativo = já venceu há tantos dias). */
  days: number | null;
};

export type HojePet = {
  appointmentId: string;
  petId: string;
  petName: string;
  breed: string;
  ageText: string;
  tutorName: string;
  /** Hora combinada da chegada (HH:mm) ou a hora real da entrada, em quem já está na creche. */
  time: string;
  vaccine: VaccineStatus;
  /** "8 de 8", "Avulsa" etc. — saldo do pacote agora. */
  balance: string;
  /** Serviço que a visita usa (creche ou hotel). */
  line: 'creche' | 'hospedagem';
};

export type HojeAlert = { petName: string; title: string; text: string; petId: string };

export type Hoje = {
  today: string;
  /** Instante do servidor (ISO), para o "Agora 07:46" do cabeçalho. */
  now: string;
  inside: number;
  firstArrival: string | null;
  lastArrival: { petName: string; time: string } | null;
  expected: number;
  nextExpected: { petName: string; time: string } | null;
  slots: { used: number; limit: number | null };
  vaccineProblems: { total: number; expired: number; soon: number };
  alert: HojeAlert | null;
  arrivals: HojePet[];
  present: HojePet[];
  /** Quem já chegou e já saiu hoje. */
  left: number;
};

/** Resultado da busca de pet ou tutor do balcão. */
export type HojeSearchHit = {
  petId: string;
  petName: string;
  breed: string;
  tutorName: string;
  /** Reserva de hoje (null = sem reserva). */
  appointmentId: string | null;
  state: 'esperado' | 'na_creche' | 'saiu' | 'sem_reserva';
};

export type PersonOption = { kind: 'tutor' | 'autorizado'; name: string; label: string };

/** O que a gaveta de entrada precisa para decidir (pet, vacina, reserva, saldo e quem pode trazer). */
export type EntryPrep = {
  petId: string;
  appointmentId: string | null;
  pet: { name: string; breed: string; line: string; tutorName: string; tutorPhone: string };
  vaccine: VaccineStatus;
  reserved: boolean;
  /** Vaga livre hoje (só importa na visita sem reserva). */
  slots: { used: number; limit: number | null };
  balance: { available: number; label: string; purchaseLabel: string | null } | null;
  bringers: PersonOption[];
  suggestedTime: string;
};

export const ENTRY_VACCINE_ACTIONS = ['conferida', 'entrar', 'nao_receber'] as const;

const hhmmField = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a hora no formato HH:mm');

export const entrySchema = z.object({
  petId: z.uuid(),
  /** Reserva de hoje; vazio = visita sem reserva. */
  appointmentId: z.uuid().nullish(),
  bringer: z.object({
    kind: z.enum(['tutor', 'autorizado', 'outro']),
    name: z.string().trim().min(1, 'Diga quem trouxe').max(80),
  }),
  time: hhmmField.optional(),
  note: z.string().trim().max(200).default(''),
  /** Só com vacina vencida. */
  vaccine: z
    .object({
      action: z.enum(ENTRY_VACCINE_ACTIONS),
      reason: z.string().trim().max(200).default(''),
    })
    .nullish(),
  /** Como conta a visita sem reserva ou sem pacote. */
  billing: z.enum(['pacote', 'avulsa']).default('pacote'),
});
export type EntryInput = z.input<typeof entrySchema>;

export type EntryResult = {
  appointmentId: string;
  /** Vacina conferida/atualizada: o saldo antes e depois. */
  balanceBefore: number | null;
  balanceAfter: number | null;
  received: boolean;
};

export const exitSchema = z
  .object({
    appointmentId: z.uuid(),
    pickup: z.object({
      kind: z.enum(['tutor', 'autorizado', 'outro']),
      name: z.string().trim().min(1, 'Diga quem veio buscar').max(80),
      doc: z.string().trim().max(40).nullish(),
    }),
    /** Saída com outra pessoa: o tutor confirmou por telefone. */
    phoneConfirmed: z.boolean().default(false),
    time: hhmmField.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.pickup.kind === 'outro') {
      if (!v.pickup.doc)
        ctx.addIssue({ code: 'custom', path: ['pickup', 'doc'], message: 'Anote o documento' });
      if (!v.phoneConfirmed)
        ctx.addIssue({
          code: 'custom',
          path: ['phoneConfirmed'],
          message: 'Confirme com o tutor por telefone antes de entregar',
        });
    }
  });
export type ExitInput = z.input<typeof exitSchema>;

export type ExitPrep = {
  appointmentId: string;
  pet: { name: string; breed: string; tutorName: string; tutorPhone: string };
  arrivedAt: string;
  arrivedBy: string;
  /** "9h58 na creche". */
  stayedMinutes: number;
  pickups: PersonOption[];
  suggestedTime: string;
};

/** Resposta da saída: o atendimento que foi encerrado. */
export interface ExitResult {
  appointmentId: string;
}

/** Busca da tela Hoje: pelo menos dois caracteres (o resto volta vazio). */
export const searchQuerySchema = z.object({ q: z.string().trim().max(60).default('') });

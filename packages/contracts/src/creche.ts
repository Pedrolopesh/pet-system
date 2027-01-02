import { z } from 'zod';

import type { Usage } from './capacity.js';
import { optionalText, requiredText } from './common.js';
import type { PlantaConfig } from './planta.js';
import type { DayPlan } from './rules.js';
import { PET_SIZES, type PetSize, type TurmaId, type TurmasDay } from './turmas.js';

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

/** Nome curto da vacina para etiquetas: sem o trecho entre parênteses ("V10 (polivalente canina)" vira "V10"). */
export const shortVaccineName = (name: string): string => {
  const short = name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return short || name.trim();
};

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
  /** Espécie do cadastro: define a ilustração da etiqueta (cachorro ou gato). */
  species?: 'cao' | 'gato' | 'outro';
  breed: string;
  ageText: string;
  tutorName: string;
  /** Hora combinada da chegada (HH:mm) ou a hora real da entrada, em quem já está na creche. */
  time: string;
  vaccine: VaccineStatus;
  /** "8 de 8", "Avulsa" etc. — saldo do pacote agora. */
  balance: string;
  /** Serviço que a visita usa (creche, hotel ou só banho). */
  line: 'creche' | 'hospedagem' | 'banho';
  /** Banho do mesmo dia (HH:mm) de quem também tem creche ou hotel: vira informação da etiqueta. */
  bath?: string | null;
  /** Entrou em dia anterior (hóspede em curso): a entrada não se desfaz hoje. */
  carriedOver?: boolean;
  /** Hora de cada passo do dia (HH:mm); null = ainda não aconteceu. */
  arrivedAt: string | null;
  readyAt: string | null;
  departedAt: string | null;
  /** Ficha do balcão: o que já existe no cadastro e o que a visita registrou. */
  tutorPhone: string;
  allergies: string;
  /** Observação da reserva e da entrada, juntas. */
  notes: string;
  belongings: string;
  /** Data (AAAA-MM-DD) do termo assinado; null = sem termo. */
  termSignedOn: string | null;
  /** Motivo registrado para receber com vacina vencida. */
  vaccineOverride: string | null;
  /** PET-181: entrou sem reserva no dia / sem saldo no pacote (só marca, nada é cobrado). */
  noReservation?: boolean;
  noBalance?: boolean;
  /** Turma pelo porte e a idade (PET-120); null = sem turma, a equipe corrige na ficha. */
  turma: TurmaId | null;
  /** Peso em kg e porte escolhido à mão (para a correção na ficha). */
  weightKg: number | null;
  /** Porte escolhido à mão; null = a turma segue o peso e a idade. */
  size: PetSize | null;
  /** Cômodo da planta onde a equipe pôs o pet nesta visita; null = o cômodo padrão da turma (PET-122). */
  roomKey?: string | null;
};

/** Um dia da faixa "Próximos dias": só creche e hotel, com a contagem real das reservas. */
export type HojeNextDay = {
  day: string;
  daycare: { used: number; limit: number | null };
  boarding: { used: number; limit: number | null };
  /** Creche fechada (limite zero no dia). */
  closed: boolean;
  /** Banhos marcados no dia (serviços feitos pela equipe de banho). */
  baths: number;
  /** Serviços que a loja oferece, na ordem do desenho (creche, hotel, banho). Ausente = os três. */
  services?: ('creche' | 'hotel' | 'banho')[];
};

/** Bloco "Vacinas para renovar": pets da casa com vacina vencida ou perto de vencer. */
export type HojeVaccines = {
  total: number;
  names: string[];
  /** Todos os pets, vencidas primeiro e depois as mais próximas de vencer. */
  items?: {
    petId: string;
    name: string;
    tutorName: string;
    species?: 'cao' | 'gato' | 'outro';
    breed: string;
    state: 'vencida' | 'vence_em_breve';
    vaccine: string | null;
    dueDay: string | null;
    /** Dias até vencer (negativo = já venceu há tantos dias). */
    days: number | null;
    text: string;
  }[];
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
  /** A caminho: reservado para hoje e ainda sem entrada. */
  arrivals: HojePet[];
  /** Na casa: deu entrada e ainda não foi marcado como pronto. */
  present: HojePet[];
  /** Pronto para sair: avisado, esperando o tutor. */
  ready: HojePet[];
  /** Já foi: saída registrada hoje. */
  departed: HojePet[];
  /** Quem já chegou e já saiu hoje. */
  left: number;
  boardingSlots: { used: number; limit: number | null };
  nextDays: HojeNextDay[];
  vaccinesToRenew: HojeVaccines;
  /** Lugares por turma e hotel, das mesmas reservas de `slots` (PET-120). */
  turmas: TurmasDay;
  /** Cômodos da planta (o modelo pronto até a creche configurar). */
  planta?: PlantaConfig;
  /** O dia mostrado é o de hoje (as setas trocam de dia; fora de hoje não há "agora"). */
  isToday?: boolean;
  /** Van do dia: quem usa o transporte e os lugares; null = ninguém com transporte no dia. */
  van?: { pets: number; seats: number | null; names: string[] } | null;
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
  pet: {
    name: string;
    breed: string;
    line: string;
    tutorName: string;
    tutorPhone: string;
    /** PET-273: linha do desenho, ex.: "Pug, macho, 2 anos · porte pequeno". */
    summary?: string;
  };
  vaccine: VaccineStatus;
  reserved: boolean;
  /** PET-273 (02d): diárias do último pacote e valor da diária avulsa em centavos (só leitura, nada é cobrado). */
  lastPackTotal?: number | null;
  dailyPrice?: number | null;
  /** PET-181 (02d): já teve pacote e hoje não resta diária. Só lido do pacote (PET-44). */
  noBalance?: boolean;
  /** Vaga livre hoje (só importa na visita sem reserva). */
  slots: { used: number; limit: number | null };
  /** `available` null = mensal, sem saldo de diárias. */
  balance: { available: number | null; label: string; purchaseLabel: string | null } | null;
  bringers: PersonOption[];
  suggestedTime: string;
  /** A creche não recebe pet com vacina vencida (regra do dono). */
  blockExpiredVaccine: boolean;
  /** Contador do mensal na semana de hoje; null = sem limite semanal. */
  plan?: DayPlan | null;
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
  /** Pertences que vieram com o pet (guia, ração, caminha...). */
  belongings: z.string().trim().max(200).default(''),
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
/** Marcar pronto para sair e desfazer um passo (PET-119). */
export const readySchema = z.object({ appointmentId: z.uuid(), time: hhmmField.optional() });
export const DAY_STEPS = ['entrada', 'pronto', 'saida'] as const;
export type DayStep = (typeof DAY_STEPS)[number];
export const undoSchema = z.object({ appointmentId: z.uuid(), step: z.enum(DAY_STEPS) });
/** Termo de responsabilidade assinado; `signedOn` nulo apaga o registro. */
export const termSchema = z.object({
  signedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a data no formato AAAA-MM-DD')
    .nullable(),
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

/** Resposta do termo: o pet atualizado. */
export interface TermResult {
  petId: string;
}

/** Resposta da saída: o atendimento que foi encerrado. */
export interface ExitResult {
  appointmentId: string;
}

/** Dia do quadro (AAAA-MM-DD); sem o campo vale hoje. */
export const hojeQuerySchema = z.object({
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a data AAAA-MM-DD').optional(),
});

/** Busca da tela Hoje: pelo menos dois caracteres (o resto volta vazio). */
export const searchQuerySchema = z.object({ q: z.string().trim().max(60).default('') });

/** Entrada pela etiqueta tocada: o atendimento escolhido (o pet pode ter banho e creche no dia). */
export const entryPrepQuerySchema = z.object({ appointmentId: z.string().uuid().optional() });

/* ---------- Agenda de vagas (PET-23, telas 04) ---------- */

export type VagasDay = {
  day: string;
  situation: DaySituation;
  used: number;
  limit: number | null;
  waiting: number;
  isToday: boolean;
  /** Motivo do dia fechado (calendário), quando houver. */
  note: string;
  /** Quem está logado ainda pode encaixar neste dia: papel, regra da creche e teto de encaixe. */
  canOverbook: boolean;
};

export type VagasWeek = {
  from: string;
  today: string;
  limit: number | null;
  days: VagasDay[];
};

export type VagaRow = {
  appointmentId: string;
  petId: string;
  petName: string;
  breed: string;
  tutorName: string;
  /** "Pacote 8 · saldo 3" ou "Diária avulsa". */
  packageLabel: string;
  vaccine: VaccineStatus;
  /** "Reserva fixa: ter, qua, sex" ou "Só nesta quarta". */
  kind: string;
  fixed: boolean;
  arrived: boolean;
};

export type WaitEntry = {
  id: string;
  position: number;
  petId: string;
  petName: string;
  breed: string;
  tutorName: string;
  /** Quando o tutor pediu (ISO). */
  requestedAt: string;
  notified: boolean;
  /** É a primeira da fila (a que será avisada). */
  next: boolean;
};

export type VagasDayDetail = {
  day: string;
  situation: DaySituation;
  used: number;
  limit: number | null;
  total: number;
  rows: VagaRow[];
  waiting: WaitEntry[];
};

export type ReservePet = {
  petId: string;
  petName: string;
  breed: string;
  tutorName: string;
  /** "Pacote 4 diárias · saldo agora: 1" ou "Diária avulsa". */
  packageLabel: string;
  /** Contador do mensal na semana do dia consultado; null = sem limite semanal. */
  plan?: DayPlan | null;
  /** A turma do pet já está cheia no dia consultado (PET-120); a tela oferece encaixe e espera. */
  turmaFull?: { turma: TurmaId; used: number; limit: number; canOverbook: boolean } | null;
};

export const reserveSchema = z.object({
  petId: z.uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  repeat: z.enum(['dia', 'semana']).default('dia'),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .default('08:00'),
  /** Dia lotado: entra na lista de espera em vez de reservar. */
  waitlist: z.boolean().default(false),
  /** Acima do limite do mensal: confirma que o dia entra como diária avulsa. */
  single: z.boolean().default(false),
  /** Dia lotado: confirma o encaixe acima do limite (dono e gerente). */
  confirmOverCapacity: z.boolean().default(false),
});
export type ReserveInput = z.input<typeof reserveSchema>;

export type ReserveResult = {
  /** Dias reservados (AAAA-MM-DD). */
  reserved: string[];
  /** Dias que não puderam ser reservados e o porquê. */
  skipped: { day: string; reason: string }[];
  waitlisted: boolean;
};

export const releaseSchema = z.object({
  appointmentId: z.uuid(),
  reason: z.string().trim().max(200).default(''),
  notify: z.boolean().default(false),
});
export type ReleaseInput = z.input<typeof releaseSchema>;

export type ReleaseResult = {
  appointmentId: string;
  /** Pet da espera que foi avisado (quando pediu para avisar). */
  notified: { petName: string; tutorName: string } | null;
};

/** Fechar o dia (PET-245): com reservas, a equipe escolhe avisar os tutores ou liberar as vagas. */
export const closeDaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Obrigatório quando o dia tem reservas. */
  action: z.enum(['avisar', 'liberar']).optional(),
  /** Liberar cancela as reservas: só vale com a confirmação. */
  confirm: z.boolean().default(false),
});
export type CloseDayInput = z.input<typeof closeDaySchema>;

export type ReopenDayResult = { day: string };

export type CloseDayResult = {
  day: string;
  reservations: number;
  action: 'avisar' | 'liberar' | null;
  /** Reservas canceladas (liberar). */
  released: number;
  /** Tutores que receberam o e-mail automático. */
  emailed: { petName: string; tutorName: string }[];
  /** Sem e-mail cadastrado: a equipe avisa por aqui, com o link do WhatsApp pronto. */
  whatsapp: { petName: string; tutorName: string; link: string | null }[];
};

/** Pedido para o dia na lista de espera (sem reservar). */
export const waitSchema = z.object({
  petId: z.uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .default('08:00'),
});
export type WaitInput = z.input<typeof waitSchema>;

export const weekQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

/* ---------- Pets e tutores, ficha e pacotes (PET-23, telas 05 a 07) ---------- */

export const PET_FILTERS = [
  'todos',
  'vacina_vencida',
  'vacina_30',
  'vacina_em_dia',
  'vacina_sem_registro',
  'saldo_acabando',
  'sem_pacote',
] as const;
export type PetFilter = (typeof PET_FILTERS)[number];

export const petsQuerySchema = z.object({
  q: z.string().trim().max(60).default(''),
  filter: z.enum(PET_FILTERS).default('todos'),
  page: z.coerce.number().int().min(1).default(1),
});

export type PetListItem = {
  petId: string;
  name: string;
  breed: string;
  species: 'cao' | 'gato' | 'outro';
  ageText: string;
  tutorName: string;
  tutorPhone: string;
  /** "8 diárias · saldo 3", "Mensal" ou null (sem pacote). */
  packageLabel: string | null;
  vaccine: VaccineStatus;
  /** Última visita (AAAA-MM-DD), quando houver. */
  lastVisit: string | null;
};

export type PetList = {
  today: string;
  now: string;
  allPets: number;
  tutors: number;
  page: number;
  pageSize: number;
  /** Pets que batem com a busca e o filtro. */
  total: number;
  counts: Record<PetFilter, number>;
  items: PetListItem[];
};

export type FichaVaccine = {
  id: string;
  vaccine: string;
  appliedAt: string;
  nextDoseAt: string | null;
  state: VaccineState;
  /** "Em dia", "Vence em 5 dias", "Vencida há 13 dias". */
  label: string;
};

export type FichaVisit = {
  day: string;
  arrived: string | null;
  arrivedBy: string | null;
  departed: string | null;
  departedBy: string | null;
};

export type PetFicha = {
  petId: string;
  name: string;
  breed: string;
  species: 'cao' | 'gato' | 'outro';
  /** Porte escolhido à mão (null: a turma sai do peso e da idade). */
  size: PetSize | null;
  /** "Golden retriever, macho, 3 anos · castrado" (só o que existe). */
  summary: string;
  allergies: string;
  vaccine: VaccineStatus;
  tutor: { id: string; name: string; phone: string; email: string };
  /** Endereço de busca (PET-193): o do pet, quando preenchido; senão, o do tutor. */
  pickup: {
    /** Endereço próprio do pet; null quando vazio (usa o do tutor). */
    own: string | null;
    /** Endereço do tutor. */
    tutor: string;
    /** O que vale para a busca: o próprio do pet, ou o do tutor quando o pet não tem. */
    effective: string;
    /** Nenhum dos dois tem endereço: a ficha mostra o aviso. */
    missing: boolean;
  };
  authorized: { id: string; name: string; phone: string }[];
  pack: {
    name: string;
    left: number;
    total: number | null;
    expiresAt: string | null;
    mensal: boolean;
  } | null;
  vaccines: FichaVaccine[];
  visits: FichaVisit[];
  visitsSummary: string;
};

export const authorizedSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(80),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    // Vazio é permitido; preenchido, 10 ou 11 dígitos (DDD e número), igual ao do tutor.
    .refine((v) => v === '' || /^\d{10,11}$/.test(v), 'Telefone com DDD: 10 ou 11 dígitos')
    .default(''),
});
export type AuthorizedInput = z.input<typeof authorizedSchema>;

/** Troca do endereço de busca do pet na ficha (PET-193): vazio volta a herdar o do tutor. */
export const petPickupSchema = z.object({
  pickupAddress: optionalText(200),
});
export type PetPickupInput = z.input<typeof petPickupSchema>;

/**
 * Correção do pet e do tutor pela ficha (PET-246). Todo campo é opcional: o que não vier não muda.
 * O PUT /clients/:id segue só para o cadastro completo.
 */
export const petEditSchema = z.object({
  name: requiredText(40).optional(),
  breed: z.string().trim().max(40).optional(),
  species: z.enum(['cao', 'gato', 'outro']).optional(),
  size: z.enum(PET_SIZES).nullable().optional(),
  tutorName: requiredText(80).optional(),
  tutorPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => /^\d{10,11}$/.test(v), 'Telefone com DDD: 10 ou 11 dígitos')
    .optional(),
});
export type PetEditInput = z.input<typeof petEditSchema>;

export type PackageType = {
  productId: string;
  name: string;
  price: number;
  /** Diárias do pacote (1 na diária avulsa; null no mensal). */
  days: number | null;
  validityDays: number | null;
  kind: 'diaria' | 'pacote' | 'mensal';
  pets: number;
};

export type PackageBalanceRow = {
  petId: string;
  petName: string;
  tutorName: string;
  packageName: string;
  /** Espécie e raça, para o retrato do pet no cartão. */
  species?: 'cao' | 'gato' | 'outro';
  breed?: string;
  /** null nas duas = mensal, sem contagem de diárias. */
  left: number | null;
  total: number | null;
  expiresAt: string | null;
  state: 'zerado' | 'acabando' | 'ok';
};

export type Pacotes = {
  today: string;
  now: string;
  activeCount: number;
  types: PackageType[];
  balances: PackageBalanceRow[];
};

export const sellPackageSchema = z.object({
  petId: z.uuid(),
  productId: z.uuid(),
  /** Valor cobrado em centavos; vazio usa o preço do pacote (só desconto, nunca acréscimo). */
  price: z.number().int().min(0).nullable().default(null),
  /** Cortesia confirmada: só com ela o valor cobrado pode ser R$ 0,00. */
  courtesy: z.boolean().default(false),
  payment: z.enum(['pix', 'credito', 'debito', 'dinheiro']).default('pix'),
  /** 07b: "Já pagou" ou "A receber" é só anotação na compra; não gera cobrança nem muda o valor. */
  paymentStatus: z.enum(['pago', 'a_receber']).default('pago'),
});
export type SellPackageInput = z.input<typeof sellPackageSchema>;

/** `available` null = há mensal em vigor, sem total de diárias. */
export type SellPackageResult = {
  saleId: string;
  petName: string;
  available: number | null;
  /** Saldo antes desta compra (null = mensal em vigor). */
  previous: number | null;
  /** Vencimento da compra (AAAA-MM-DD); null = sem vencimento. */
  expiresAt: string | null;
};

/** Dia consultado junto do pet, para o contador do mensal. */
export const reservePetQuerySchema = z.object({
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** Remarcação: o atendimento que está sendo movido não conta. */
  appointmentId: z.uuid().optional(),
});

/** Reservar a partir da lista de espera: aceita a diária avulsa acima do limite do mensal. */
export const promoteSchema = z
  .object({
    single: z.boolean().default(false),
    confirmOverCapacity: z.boolean().default(false),
    /** 04d: a equipe marcou "avisar o tutor". Só fica registrado; o envio é do PET-40. */
    notify: z.boolean().default(false),
  })
  .default({ single: false, confirmOverCapacity: false, notify: false });

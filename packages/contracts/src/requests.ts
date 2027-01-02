import { z } from 'zod';

/* ---------- Orçamento e pedido de reserva (PET-33) ---------- */

export type RequestKind = 'creche' | 'hotel';
export type RequestStatus = 'pendente' | 'aguardando_tutor' | 'confirmada' | 'recusada' | 'cancelada';

/** Tipo de linha do orçamento. */
export type LineKind = 'hotel' | 'creche' | 'meia' | 'extra' | 'transporte_ida' | 'transporte_volta';

export type RequestLine = {
  kind: LineKind;
  productId: string;
  label: string;
  /** Dia a que a linha se refere (AAAA-MM-DD), quando houver. */
  day: string | null;
  qty: number;
  unit: number;
  total: number;
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** O que o tutor monta: pet, datas e serviços. O servidor calcula o resto. */
export const quoteSchema = z
  .object({
    petId: z.uuid(),
    kind: z.enum(['creche', 'hotel']),
    /** Hotel: entrada e saída. Creche: primeiro dia (e os demais em `days`). */
    startDay: day,
    endDay: day.optional(),
    /** Creche: os dias marcados (inclui `startDay`). */
    days: z.array(day).max(31).default([]),
    /** Creche: meia diária em vez da diária inteira. */
    half: z.boolean().default(false),
    /** Serviços extras (banho e tosa etc.) pelo id do produto. */
    extras: z.array(z.uuid()).max(10).default([]),
    /** Transporte: produto do trecho (faixa de distância) e quais trechos. */
    transportId: z.uuid().nullable().default(null),
    ida: z.boolean().default(false),
    volta: z.boolean().default(false),
    /** O tutor aceitou que os dias acima do limite do mensal entrem como diária avulsa. */
    single: z.boolean().default(false),
  })
  .refine((q) => q.kind !== 'hotel' || (q.endDay !== undefined && q.endDay > q.startDay), {
    path: ['endDay'],
    message: 'A saída precisa ser depois da entrada',
  });
export type QuoteInput = z.input<typeof quoteSchema>;

export type QuoteCheck = { label: string; free: number | null; limit: number | null; ok: boolean };

export type Quote = {
  lines: RequestLine[];
  total: number;
  nights: number | null;
  days: number;
  /** Vaga e van nos dias do pedido. */
  checks: QuoteCheck[];
  /** Motivo que impede enviar (sem vaga, dia fechado...); null = pode enviar. */
  blocked: string | null;
  /** Aviso que não impede (ex.: sem van na ida). */
  notes: string[];
  /** Mensal com limite por semana; null/ausente = sem contador. */
  plan?: QuotePlan | null;
};

export type QuotePlan = {
  /** Por semana do pedido (`from` = a segunda-feira). */
  weeks: { from: string; used: number; limit: number }[];
  /** Dias do pedido que passam do limite e entram como diária avulsa. */
  singleDays: string[];
};

export type OfferService = { productId: string; name: string; price: number; note: string };

export type QuoteOptions = {
  shopName: string;
  pets: { id: string; name: string; breed: string }[];
  daycare: OfferService | null;
  half: OfferService | null;
  hotel: OfferService | null;
  extras: OfferService[];
  transport: OfferService[];
  /** Tabela de preços exibida no fim do orçamento. */
  prices: { label: string; price: number }[];
  /** Dias em que a creche não abre e/ou não tem van (AAAA-MM-DD). */
  closedDays: string[];
  noVanDays: string[];
  customerSince: number | null;
};

export const requestSendSchema = quoteSchema;

export const proposalSchema = z.object({
  /** Tirar a van na ida e/ou na volta. */
  removeLegs: z.array(z.enum(['ida', 'volta'])).max(2).default([]),
  /** Datas novas (hotel: entrada e saída; creche: primeiro dia, mantendo os demais). */
  newStartDay: day.optional(),
  newEndDay: day.optional(),
  /** Creche: trocar diária inteira por meia diária (5 horas) ou o contrário. */
  half: z.boolean().optional(),
  message: z.string().trim().max(300).default(''),
});
export type ProposalInput = z.input<typeof proposalSchema>;

/** O tutor lê o motivo da recusa: sem ele a recusa não vale. */
export const refuseSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Escreva o motivo da recusa: o tutor vai ler. Ex.: "Sem vaga nesses dias".')
    .max(300),
});
export type RefuseInput = z.input<typeof refuseSchema>;

export type RequestProposal = {
  lines: RequestLine[];
  total: number;
  startDay: string;
  endDay: string;
  message: string;
  /** Resumo das mudanças em texto ("Sem transporte na ida"). */
  changes: string[];
};

export type RequestView = {
  id: string;
  petId: string;
  petName: string;
  breed: string;
  /** Espécie do pet, para o retrato do cartão. */
  species?: 'cao' | 'gato' | 'outro';
  tutorName: string;
  kind: RequestKind;
  status: RequestStatus;
  startDay: string;
  endDay: string;
  /** "Hotel, 22/12 a 29/12" / "Creche, 22/12". */
  title: string;
  lines: RequestLine[];
  total: number;
  createdAt: string;
  answeredAt: string | null;
  proposal: RequestProposal | null;
  refusedBy: 'creche' | 'tutor' | null;
  refuseReason: string;
  overCapacity: boolean;
  /** Pagamento anotado pela loja (PET-6); null ou ausente = aguardando pagamento. */
  payment?: RequestPayment | null;
};

export type PaymentMethod = 'pix' | 'credito' | 'debito' | 'dinheiro';
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: 'Pix',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
};
export type RequestPayment = { amount: number; day: string; method: PaymentMethod; receipt: string };

/** Pedido na fila da creche, com a vaga e a van revalidadas agora. */
export type QueueItem = RequestView & {
  /** "Vaga 22–29/12: 6 de 8 livres", com o tom do aviso. */
  checks: { text: string; tone: 'ok' | 'danger' | 'warn' }[];
  /** Mudanças desde que o tutor enviou (a van lotou etc.). */
  changed: string[];
  /** O pedido cabe sem encaixe. */
  fits: boolean;
  /** Vagas livres até o teto de encaixe (teto menos as ocupadas); null sem limite. */
  freeSlots: number | null;
  /** Teto de encaixe do dia (limite × percentual); null sem limite. */
  slotLimit: number | null;
  /** Encaixar acima do limite ainda cabe no teto da creche. */
  canOverbook: boolean;
  /** Pode tirar a van da ida. */
  vanIdaFull: boolean;
  vanVoltaFull: boolean;
  /** Transporte num dia em que a van não roda (PET-76): não confirma como está. */
  noVanDay?: boolean;
  /** Passou do prazo de resposta da creche (PET-76). */
  overdue?: boolean;
};

export type Queue = {
  today: string;
  now: string;
  pending: QueueItem[];
  waitingTutor: RequestView[];
  recent: RequestView[];
  /** Pedidos pendentes e confirmados, com e sem pagamento anotado (PET-6). */
  payments?: RequestView[];
  rules: { daycareSlots: number; boardingSlots: number; vanSeats: number; overbookPercent: number };
};

export type TutorRequests = { requests: RequestView[] };

/** Confirmar como pedido; `overbook` (dono e gerente) encaixa acima do limite. */
export const confirmRequestSchema = z.object({ overbook: z.boolean().default(false) });
export type ConfirmRequestInput = z.input<typeof confirmRequestSchema>;

/** Anotar o pagamento de uma reserva (PET-6). O comprovante vale uma vez por loja. */
export const registerPaymentSchema = z.object({
  amount: z.number().int().positive('Diga o valor recebido.').max(100_000_000),
  day: day,
  method: z.enum(['pix', 'credito', 'debito', 'dinheiro']),
  receipt: z
    .string()
    .trim()
    .min(3, 'Escreva o identificador do comprovante.')
    .max(80)
    .transform((v) => v.toUpperCase().replace(/\s+/g, '')),
});
export type RegisterPaymentInput = z.input<typeof registerPaymentSchema>;

const semLinha = (l: RequestLine): RequestLine => {
  const copy: Partial<RequestLine> = { ...l };
  delete copy.unit;
  delete copy.total;
  return copy as RequestLine;
};

/**
 * Tira todo valor em dinheiro do pedido (PET-275): preço, total, proposta e pagamento. Usado na
 * resposta da API para o atendente; as chaves somem, não viram zero. O tipo continua o mesmo
 * porque só o atendente recebe esta forma, e a tela dele não lê valores.
 */
export const requestWithoutValues = <T extends RequestView>(r: T): T => {
  const copy: Partial<RequestView> = { ...r, lines: r.lines.map(semLinha) };
  delete copy.total;
  delete copy.payment;
  if (r.proposal) {
    const proposal: Partial<RequestProposal> = { ...r.proposal, lines: r.proposal.lines.map(semLinha) };
    delete proposal.total;
    copy.proposal = proposal as RequestProposal;
  }
  return copy as T;
};

export const queueWithoutValues = (q: Queue): Queue => ({
  ...q,
  pending: q.pending.map(requestWithoutValues),
  waitingTutor: q.waitingTutor.map(requestWithoutValues),
  recent: q.recent.map(requestWithoutValues),
  payments: (q.payments ?? []).map(requestWithoutValues),
});

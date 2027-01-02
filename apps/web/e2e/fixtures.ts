import type { Route } from "@playwright/test";
import type {
  Account,
  AuthResponse,
  Appointment,
  ClientDetail,
  ClientSupportCount,
  ClinicalFile,
  ClinicalPet,
  InstagramSettings,
  InstagramStatus,
  Quote,
  QuoteOptions,
  CrechePainel,
  Dashboard,
  DayPoint,
  Financial,
  Hoje,
  HojePet,
  MarketingList,
  MarketingTips,
  MedicalRecord,
  Me,
  Pacotes,
  PetFicha,
  PetList,
  PetListItem,
  PrescriptionDoc,
  Product,
  PublicShop,
  Queue,
  Report,
  Shop,
  ShopRules,
  SupportConversation,
  SupportMessage,
  SupportThread,
  TutorConversation,
  TutorMe,
  VaccineStatus,
  VagasDayDetail,
  VagasWeek,
} from "@petsystem/contracts";

/**
 * PET-152: dados de teste da medição de layout. A API é respondida no navegador, sem banco:
 * o nome comprido da creche e o selo "Teste: 10 dias" são os textos que mais estouram o topo.
 * Datas fixas (não dependem do dia de hoje) para o CI em UTC não quebrar.
 */
export const NOME_CRECHE = "CTD - Centro de Treinamento Canino";
export const SLUG = "ctd-centro-de-treinamento-canino";
export const PET_LONGO = "Thor de Almas de Ouro e Prata";
export const TUTOR_LONGO = "Maria das Dores de Souza e Silva";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOJE = "2026-12-26";
const AGORA = "2026-12-26T12:00:00.000Z";

const shop: Shop = {
  id: id(1),
  name: NOME_CRECHE,
  isDemo: false,
  businessTypes: ["creche"],
  plan: "teste",
  trialEndsAt: "2027-01-05T12:00:00.000Z",
  opensAt: "08:00",
  closesAt: "18:00",
  slug: SLUG,
  bookingEnabled: true,
  bookingNoticeHours: 2,
  cancelNoticeHours: 4,
  bookingWindowDays: 21,
  transportPickupStart: "07:00",
  transportPickupEnd: "08:00",
  transportReturnStart: "15:00",
  transportReturnEnd: "17:00",
  transportMinutesPerStop: 8,
  transportWarnStops: 2,
  transportLateMinutes: 15,
  transportOrderRoles: ["dono", "gerente", "motorista"],
  transportEmailWithoutPush: true,
  transportGoEarly: true,
  logoUrl: null,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
};

const me: Me = {
  user: { id: id(2), name: "Dona Teste", email: "dona@exemplo.test", role: "dono" },
  shop,
};

const CHAVE_ACESSO = "acesso-teste";
const CHAVE_RENOVACAO = "refresh-teste";
const CHAVE_TUTOR = "tutor-teste";
export const auth: AuthResponse = { accessToken: CHAVE_ACESSO, refreshToken: CHAVE_RENOVACAO, expiresIn: 900, ...me };

const servico = (n: number, nome: string, preco: number) => ({
  id: id(n),
  name: nome,
  price: preco,
  durationMinutes: 540,
});

const publicShop: PublicShop = {
  name: NOME_CRECHE,
  slug: SLUG,
  businessTypes: ["creche"],
  opensAt: "08:00",
  closesAt: "18:00",
  bookingNoticeHours: 2,
  cancelNoticeHours: 4,
  bookingWindowDays: 21,
  isDemo: false,
  services: [
    servico(11, "Creche diária com transporte de ida e volta", 8000),
    servico(12, "Hospedagem completa com banho e tosa", 12000),
  ],
  logoUrl: null,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
};

const pet: ClinicalPet = {
  id: id(21),
  name: PET_LONGO,
  species: "cao",
  breed: "Golden retriever",
  birthDate: "2023-05-10",
  sex: "macho",
  neutered: true,
  allergies: "Pólen",
  client: { id: id(22), name: TUTOR_LONGO, phone: "48999990000", email: "tutor@exemplo.test" },
};

const vacinaOk: VaccineStatus = { state: "em_dia", label: "Em dia", vaccine: null, dueDay: null, days: null };
// A ficha do pet mostra o botão "Atualizar vacina" (e a gaveta) só com a vacina vencida.
const vacinaVencida: VaccineStatus = { state: "vencida", label: "Vencida", vaccine: "Antirrábica", dueDay: "2026-12-01", days: -25 };

const hojePet: HojePet = {
  appointmentId: id(31),
  petId: id(21),
  petName: PET_LONGO,
  species: "cao",
  breed: "Golden retriever",
  ageText: "3 anos",
  tutorName: TUTOR_LONGO,
  time: "08:30",
  vaccine: vacinaOk,
  balance: "8 diárias · saldo 3",
  line: "creche",
  arrivedAt: null,
  readyAt: null,
  departedAt: null,
  // PET-267: o roteiro do QA mostra o cartão "Sem reserva" (itens 1 e 2 do PET-261).
  noReservation: true,
  tutorPhone: "48999990000",
  allergies: "Pólen",
  notes: "",
  belongings: "Coleira azul e um brinquedo",
  termSignedOn: "2026-06-01",
  vaccineOverride: null,
  turma: "grandes",
  weightKg: 28,
  size: null,
};

const hoje: Hoje = {
  today: HOJE,
  now: AGORA,
  inside: 1,
  firstArrival: "08:30",
  lastArrival: { petName: PET_LONGO, time: "08:30" },
  expected: 2,
  nextExpected: { petName: "Mel de Almas de Ouro", time: "09:00" },
  slots: { used: 2, limit: 10 },
  vaccineProblems: { total: 1, expired: 0, soon: 1 },
  alert: null,
  arrivals: [hojePet],
  present: [],
  ready: [],
  departed: [],
  left: 0,
  boardingSlots: { used: 1, limit: 4 },
  // PET-267: sete dias, com dia de dois dígitos, creche fechada e hotel sem vaga, para o medir ver os chips.
  nextDays: [
    { day: "2026-12-27", daycare: { used: 7, limit: 10 }, boarding: { used: 2, limit: 4 }, closed: false, baths: 3 },
    { day: "2026-12-28", daycare: { used: 0, limit: 0 }, boarding: { used: 0, limit: 0 }, closed: true, baths: 0 },
    { day: "2026-12-29", daycare: { used: 12, limit: 15 }, boarding: { used: 10, limit: 10 }, closed: false, baths: 11 },
    { day: "2026-12-30", daycare: { used: 1, limit: 10 }, boarding: { used: 0, limit: 0 }, closed: false, baths: 0 },
    { day: "2026-12-31", daycare: { used: 5, limit: 10 }, boarding: { used: 3, limit: 4 }, closed: false, baths: 1 },
    { day: "2027-01-01", daycare: { used: 0, limit: 0 }, boarding: { used: 0, limit: 0 }, closed: true, baths: 0 },
    { day: "2027-01-02", daycare: { used: 4, limit: 10 }, boarding: { used: 1, limit: 4 }, closed: false, baths: 2 },
  ],
  vaccinesToRenew: {
    total: 1,
    names: ["Mel de Almas de Ouro"],
    items: [
      {
        petId: id(26),
        name: "Mel de Almas de Ouro",
        tutorName: TUTOR_LONGO,
        species: "cao",
        breed: "Labrador",
        state: "vencida",
        vaccine: "Antirrábica",
        dueDay: "2026-12-13",
        days: -13,
        text: "Vacina vencida · banho 10h55",
      },
    ],
  },
  turmas: {
    day: HOJE,
    daycare: { used: 2, limit: 10 },
    turmas: [{ turma: "grandes", used: 1, limit: 5, pets: [{ petId: id(21), petName: PET_LONGO, species: "cao", breed: "Golden retriever" }] }],
    semTurma: [],
    hotel: { used: 1, limit: 4, pets: [] },
  },
  van: { pets: 1, seats: 6, names: [PET_LONGO] },
  isToday: true,
};

const painel: CrechePainel = {
  today: HOJE,
  daycare: { used: 2, limit: 10 },
  boarding: { used: 1, limit: 4 },
  transport: { available: true, pets: 1, seats: { used: 1, limit: 6 } },
  nextClosed: null,
  week: [],
  tasks: [{ id: "t1", title: "Vacina vencida", detail: "Mel de Almas de Ouro", action: "Ver", href: "/app/vacinas/" }],
  birthdays: [],
};

const petListItem: PetListItem = {
  petId: id(21),
  name: PET_LONGO,
  breed: "Golden retriever",
  species: "cao",
  ageText: "3 anos",
  tutorName: TUTOR_LONGO,
  tutorPhone: "48999990000",
  packageLabel: "8 diárias · saldo 3",
  vaccine: vacinaOk,
  lastVisit: HOJE,
};

const petList: PetList = {
  today: HOJE,
  now: AGORA,
  allPets: 1,
  tutors: 1,
  page: 1,
  pageSize: 20,
  total: 1,
  counts: { todos: 1, vacina_vencida: 0, vacina_30: 0, vacina_em_dia: 1, vacina_sem_registro: 0, saldo_acabando: 0, sem_pacote: 0 },
  items: [petListItem],
};

const ficha: PetFicha = {
  petId: id(21),
  name: PET_LONGO,
  breed: "Golden retriever",
  species: "cao",
  size: null,
  summary: "Golden retriever, macho, 3 anos · castrado",
  allergies: "Pólen",
  vaccine: vacinaVencida,
  tutor: { id: id(22), name: TUTOR_LONGO, phone: "48999990000", email: "tutor@exemplo.test" },
  pickup: { own: null, tutor: "Rua das Flores, 123", effective: "Rua das Flores, 123", missing: false },
  authorized: [{ id: id(23), name: "João das Dores de Souza", phone: "48999990001" }],
  pack: { name: "Pacote de 8 diárias com transporte", left: 3, total: 8, expiresAt: "2027-03-26", mensal: false },
  vaccines: [{ id: id(24), vaccine: "Antirrábica", appliedAt: "2026-06-01", nextDoseAt: "2027-06-01", state: "em_dia", label: "Em dia" }],
  visits: [{ day: HOJE, arrived: "08:30", arrivedBy: TUTOR_LONGO, departed: null, departedBy: null }],
  visitsSummary: "1 visita neste mês",
};

const tutorMe: TutorMe = {
  shop: publicShop,
  client: { id: id(22), name: TUTOR_LONGO, phone: "48999990000", email: "tutor@exemplo.test", pickupAddress: "Rua das Flores, 123" },
  pets: [
    {
      id: id(21),
      name: PET_LONGO,
      species: "cao",
      breed: "Golden retriever",
      pickupAddress: null,
      photoUrl: null,
      vaccines: [{ vaccine: "Antirrábica", appliedAt: "2026-06-01", nextDoseAt: "2027-06-01", overdue: false }],
    },
  ],
  upcoming: [],
  past: [],
  notices: [{ id: id(25), text: "Amanhã não tem transporte", day: "2026-12-27", author: "Dona Teste", sentAt: AGORA }],
};

const vagas: VagasWeek = {
  from: HOJE,
  today: HOJE,
  limit: 10,
  days: [{ day: HOJE, situation: "aberta", used: 2, limit: 10, waiting: 0, isToday: true, note: "", canOverbook: true }],
};

/** Fila de pedidos de reserva: vazia, com as regras da creche (a tela lê `rules`). */
const fila: Queue = {
  today: HOJE,
  now: AGORA,
  pending: [],
  waitingTutor: [],
  recent: [],
  rules: { daycareSlots: 10, boardingSlots: 4, vanSeats: 6, overbookPercent: 10 },
};

const vagasDia: VagasDayDetail = {
  day: HOJE,
  situation: "aberta",
  used: 2,
  limit: 10,
  total: 2,
  rows: [],
  waiting: [],
};

const pacotes: Pacotes = {
  today: HOJE,
  now: AGORA,
  activeCount: 1,
  types: [
    { productId: id(41), name: "Pacote de 8 diárias com transporte", price: 56000, days: 8, validityDays: 90, kind: "pacote", pets: 1 },
  ],
  balances: [
    {
      petId: id(21),
      petName: PET_LONGO,
      tutorName: TUTOR_LONGO,
      packageName: "Pacote de 8 diárias com transporte",
      left: 3,
      total: 8,
      expiresAt: "2027-03-26",
      state: "ok",
    },
  ],
};

const dashboard: Dashboard = {
  today: { revenue: 16000, sales: 2 },
  month: { revenue: 320000, sales: 40, averageTicket: 8000 },
  clients: 1,
  lowStock: [{ id: id(701), name: "Escova Rasqueadeira", stock: 3, minStock: 5 }],
  last14Days: [],
  recentSales: [],
};

// A tela monta o rótulo do período com o primeiro dia; lista vazia quebra a página.
const DIAS: DayPoint[] = [
  { day: "2026-12-24", revenue: 100000, sales: 12 },
  { day: "2026-12-25", revenue: 120000, sales: 14 },
  { day: "2026-12-26", revenue: 100000, sales: 14 },
];

const report: Report = {
  days: 30,
  from: "2026-11-26",
  to: HOJE,
  revenue: 320000,
  sales: 40,
  averageTicket: 8000,
  grossProfit: 240000,
  revenueChange: null,
  byDay: DIAS,
  topProducts: [],
  byCategory: [],
  byPayment: [],
  byEmployee: [],
};

const financial: Financial = {
  period: "30",
  from: "2026-11-26",
  to: HOJE,
  lines: [{ line: "creche", revenue: 320000 }],
  revenue: 320000,
  cost: 80000,
  grossProfit: 240000,
  byDay: DIAS,
};

const clinicalFile: ClinicalFile = {
  pet,
  records: [],
  vaccinations: [
    { id: id(51), vaccine: "Antirrábica", appliedAt: "2026-06-01", nextDoseAt: "2027-06-01", batch: "L123", vet: null, removable: false },
  ],
  weights: [],
};

const registro: MedicalRecord = {
  id: id(52),
  kind: "consulta",
  at: AGORA,
  weightKg: 28,
  temperatureC: 38.5,
  complaint: "Revisão de rotina",
  exam: "Sem alterações",
  diagnosis: "Saudável",
  treatment: "Manter a rotina",
  prescription: [],
  vet: null,
  author: null,
  appointmentId: null,
  editable: false,
};

const prescription: PrescriptionDoc = {
  shop: { name: NOME_CRECHE },
  record: registro,
  pet,
};

const account: Account = {
  shop,
  members: [{ id: id(2), name: "Dona Teste", email: "dona@exemplo.test", role: "dono", lastLoginAt: null }],
  invites: [],
  usage: { users: 1, professionals: 1 },
};

const rules: ShopRules = {
  daycareSlots: 10,
  boardingSlots: 4,
  vanSeats: 6,
  overbookPercent: 10,
  attendantCanConfirm: true,
  responseHours: 24,
  vanWeekdays: [1, 2, 3, 4, 5],
  closedWeekdays: [0],
  overbookOnVagas: true,
  blockExpiredVaccine: false,
  puppyMaxMonths: 12,
  smallMaxKg: 10,
  mediumMaxKg: 20,
  turmaSlotsFilhotes: null,
  turmaSlotsPequenos: null,
  turmaSlotsMedios: null,
  turmaSlotsGrandes: null,
};

const marketingList: MarketingList = { posts: [], scheduled: [], readyCount: 0 };

const tips: MarketingTips = {
  segment: "creche",
  segments: ["creche"],
  current: { title: "Dica da semana", text: "Fotografe o pet na entrada e mande para o tutor.", week: 1 },
  previous: [],
  total: 1,
  links: { instagram: "https://instagram.com/", adsManager: "https://business.facebook.com/" },
};

const mensagem: SupportMessage = {
  id: id(62),
  sender: "tutor",
  body: "Obrigado pelo cuidado com o Thor!",
  createdAt: AGORA,
  needsReply: true,
};

/** Conversa vista pelo tutor no portal. */
const tutorConversation: TutorConversation = { id: id(61), channel: "portal", messages: [mensagem] };

const supportConversation: SupportConversation = {
  id: id(61),
  channel: "portal",
  clientName: TUTOR_LONGO,
  tutorEmail: "tutor@exemplo.test",
  lastMessageAt: AGORA,
  pending: 1,
  lastMessage: { sender: "tutor", body: mensagem.body, createdAt: AGORA },
};

/** Conversa aberta no painel da creche. */
const supportThread: SupportThread = { ...supportConversation, messages: [mensagem] };

/** PET-168: produtos com nomes compridos, para a medição ver o nome inteiro. */
const produto = (n: number, name: string, category: Product["category"], price: number, stock: number | null, minStock: number): Product => ({
  id: id(n), name, category, price, cost: Math.round(price / 2), stock, minStock, durationMinutes: null, onlineBooking: false,
  performerRole: null, billingType: null, serviceLine: null, packageDays: null, validityDays: null, daysPerWeek: null,
  occupiesSlot: false, active: true,
});
const produtos: Product[] = [
  produto(701, "Escova Rasqueadeira", "acessorio", 3990, 3, 5),
  produto(702, "Tapete Higiênico Superabsorvente 30 un.", "higiene", 6490, 0, 10),
  produto(703, "Antipulgas e Carrapatos 10 a 25 kg", "farmacia", 8990, 22, 5),
];

/** PET-168: um atendimento de 60 e um de 30 minutos no dia pedido, com pet e tutor de nome comprido. */
function atendimentosDoDia(dia: string): Appointment[] {
  const um = (n: number, inicio: string, fim: string, servico: string, kind: "creche" | "banho"): Appointment => ({
    id: id(n),
    startsAt: `${dia}T${inicio}:00.000Z`,
    endsAt: `${dia}T${fim}:00.000Z`,
    status: "agendado",
    price: 8000,
    notes: "",
    client: { id: id(22), name: TUTOR_LONGO, phone: "48999990000" },
    pet: { id: id(21), name: PET_LONGO, species: "cao", breed: "Golden retriever" },
    service: { id: id(11), name: servico, serviceLine: "creche", occupiesSlot: kind === "creche", serviceKind: kind },
    employee: null,
    saleId: null,
    source: "balcao",
    withTransport: false,
    transportPrice: null,
    overCapacity: false,
    overCapacityBy: null,
    overCapacityAt: null,
  });
  return [
    um(801, "13:00", "14:00", "Creche diária com transporte de ida e volta", "creche"),
    um(802, "16:00", "16:30", "Banho e tosa higiênica completa", "banho"),
  ];
}

/** Responde a API inteira com dados de teste; rota nova cai no padrão (lista vazia ou objeto vazio). */
export async function responderApi(route: Route): Promise<void> {
  const url = new URL(route.request().url());
  const path = url.pathname.replace(/^\/v1/, "");
  const metodo = route.request().method();
  const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  if (path === "/auth/refresh" || path === "/auth/demo") return json(auth);
  if (path === "/auth/me") return json(me);
  if (path === "/auth/logout") return route.fulfill({ status: 204 });
  if (path === "/account") return json(account);
  if (path === "/account/rules") return json(rules);
  if (path === "/account/rules/confirmacao") return json({ canConfirm: true, approvers: ["Dona Teste"] });
  if (path === "/creche/hoje") return json(hoje);
  if (path === "/creche/painel") return json(painel);
  if (path === "/creche/vagas") return json(vagas);
  if (path === "/creche/pacotes") return json(pacotes);
  if (path === "/creche/turmas") return json(hoje.turmas);
  if (path === "/creche/pedidos") return json(fila);
  if (path.startsWith("/creche/vagas/dia/")) return json(vagasDia);
  if (path === "/creche/pets") return json(petList);
  if (path.startsWith("/creche/pets/")) return json(ficha);
  if (path === "/creche/planta") return json({ rooms: [], custom: false });
  if (path === "/capacity/settings") return json({ daycareCapacity: 10, boardingCapacity: 4, transportSeats: 6 });
  if (path === "/capacity/occupancy") return json([]);
  if (path === "/capacity/exceptions") return json([]);
  if (path === "/diary/settings") return json({ limits: { maxPhotoBytes: 10485760, maxVideoBytes: 104857600, maxPerPost: 5 }, available: true, transcription: { available: true, enabled: false, acceptedAt: null, acceptedBy: null }, config: { momentPasseio: true, momentEsteira: true, momentAlmoco: true, momentDescanso: true, momentBanho: true, audioRecord: true, audioTranscribe: true, audioTutorListens: true } });
  if (path === "/diary/config") {
    const config = { momentPasseio: true, momentEsteira: true, momentAlmoco: true, momentDescanso: true, momentBanho: true, audioRecord: true, audioTranscribe: true, audioTutorListens: true };
    return json({ config, defaults: config, offSince: {}, transcriptionReady: false });
  }
  if (path.startsWith("/diary/summary")) {
    const pet = (petId: string, name: string, breed: string, hasReport: boolean) => ({ petId, name, breed, species: "cao", size: "grande", records: hasReport ? 3 : 1, breakdown: { arrival: 1, posts: hasReport ? 2 : 0, bath: 0 }, momentsDone: hasReport ? 2 : 0, momentsTotal: 5, lastMoment: hasReport ? "passeio" : "entrada", lastRecordAt: "2026-12-29T13:15:00.000Z", lastRecordKind: hasReport ? "foto" : "chegada", hasReport, hasAudio: false, hasBath: false });
    return json({ day: "2026-12-29", totals: { pets: 2, withReport: 1, withoutReport: 1, audiosTranscribed: 0 }, pets: [pet("p1", "Mel", "Golden Retriever", true), pet("p2", "Bento", "Beagle", false)] });
  }
  if (path === "/diary") return json([]);
  if (path === "/instagram/status") return json({ state: "desconectada", intervalMinutes: 120, canEdit: true, lastSyncAt: null, lastSyncError: null, queue: [] } satisfies InstagramStatus);
  if (path === "/instagram/settings") return json({ connection: { state: "desconectada", intervalMinutes: 120, canEdit: true } } satisfies InstagramSettings);
  if (path === "/vaccine-reminders") return json({ enabled: false, daysBefore: 30, repeatDays: 7 });
  if (path === "/notices") return json([]);
  if (path === "/marketing/posts") return json(marketingList);
  if (path === "/marketing/posts/photo-policy") return json({ enabled: false, allowedPrefix: "" });
  if (path === "/marketing/dicas") return json(tips);
  if (path === "/support/conversations") return json([supportConversation]);
  if (path.startsWith("/support/conversations/")) return json(supportThread);
  if (path === "/dashboard") return json(dashboard);
  if (path === "/reports") return json(report);
  if (path === "/financial") return json(financial);
  if (path === "/sales") return json({ items: [], total: 0, page: 1, pageSize: 20 });
  if (path === "/appointments") return json(atendimentosDoDia(url.searchParams.get("from") ?? HOJE));
  if (path.startsWith("/appointments/")) {
    return json({
      id: id(31),
      startsAt: "2026-12-26T08:30:00.000Z",
      endsAt: "2026-12-26T09:30:00.000Z",
      status: "agendado",
      price: 8000,
      notes: "",
      client: { id: id(22), name: TUTOR_LONGO, phone: "48999990000" },
      pet: { id: id(21), name: PET_LONGO, species: "cao", breed: "Golden retriever" },
      service: { id: id(11), name: "Creche diária com transporte de ida e volta", serviceLine: "creche", occupiesSlot: true, serviceKind: "creche" },
      employee: null,
      saleId: null,
      source: "balcao",
      withTransport: false,
      transportPrice: null,
      overCapacity: false,
      overCapacityBy: null,
      overCapacityAt: null,
    } satisfies Appointment);
  }
  if (path === "/clients") return json([]);
  if (path.startsWith("/clients/") && path.endsWith("/support-count")) return json({ conversations: 0 } satisfies ClientSupportCount);
  if (path.startsWith("/clients/")) {
    return json({
      id: id(22),
      name: TUTOR_LONGO,
      phone: "48999990000",
      email: "tutor@exemplo.test",
      notes: "",
      pets: [{ id: id(21), name: PET_LONGO, species: "cao", breed: "Golden retriever", pickupAddress: null, photoUrl: null }],
      createdAt: AGORA,
      balance: 0,
      pickupAddress: "",
      stats: { purchases: 0, spent: 0, lastPurchaseAt: null },
    } satisfies ClientDetail);
  }
  if (path === "/employees") return json([]);
  if (path === "/products") {
    const categoria = url.searchParams.get("category");
    return json(produtos.filter((p) => (categoria ? p.category === categoria : true)));
  }
  if (path === "/notes") return json([]);
  if (path === "/calendario") return json([]);
  if (path === "/vaccinations/due") return json([]);
  if (path.startsWith("/pets/") && path.endsWith("/clinical")) return json(clinicalFile);
  if (path.startsWith("/pets/") && path.endsWith("/health")) return json(pet);
  if (path.startsWith("/records/") && path.endsWith("/prescription")) return json(prescription);
  if (path.startsWith("/public/shops/") && path.endsWith("/slots")) return json({ day: HOJE, slots: ["09:00", "10:00"] });
  if (path.startsWith("/public/shops/") && path.endsWith("/demo")) return json({ token: CHAVE_TUTOR, expiresIn: 900, registered: true });
  if (path.startsWith("/public/shops/") && path.endsWith("/entrada")) return json(publicShop);
  if (path.startsWith("/public/shops/")) return json(publicShop);
  if (path === "/tutor/me") return json(tutorMe);
  if (path === "/tutor/diary") return json([]);
  if (path === "/tutor/reservas/pedidos") return json({ requests: [] });
  if (path === "/tutor/reservas/opcoes")
    return json({
      shopName: NOME_CRECHE,
      pets: [{ id: id(21), name: PET_LONGO, breed: "Golden retriever" }],
      daycare: { productId: id(11), name: "Creche diária com transporte de ida e volta", price: 8000, note: "Das 8h às 17h" },
      half: null,
      hotel: { productId: id(12), name: "Hospedagem completa com banho e tosa", price: 12000, note: "Por noite" },
      extras: [],
      transport: [],
      prices: [{ label: "Creche diária", price: 8000 }],
      closedDays: [],
      noVanDays: [],
      customerSince: null,
    } satisfies QuoteOptions);
  // Sem esta resposta o orçamento vem como {} e a tela quebra em `quote.checks.map`.
  if (path === "/tutor/reservas/orcamento")
    return json({ lines: [], total: 8000, nights: null, days: 1, checks: [], blocked: null, notes: [] } satisfies Quote);
  if (path === "/tutor/support") return json(tutorConversation);
  if (path === "/tutor/support/messages") return json(tutorConversation);

  if (path === "/transport/routes") {
    const leg = url.searchParams.get("leg") === "volta" ? "volta" : "ida";
    const parada = (n: number, pet: string, tutor: string, hora: string) => ({
      id: id(900 + n),
      appointmentId: id(910 + n),
      position: n,
      status: "pendente",
      species: "cao",
      address: "Rua das Flores, 123",
      petName: pet,
      clientName: tutor,
      estimatedAt: `2026-12-30T${hora}:00.000Z`,
      actualAt: null,
      warn: false,
      late: false,
    });
    return json({
      day: HOJE,
      leg,
      suggested: true,
      settings: {
        pickupStart: "07:00",
        pickupEnd: "08:00",
        returnStart: "15:00",
        returnEnd: "17:00",
        minutesPerStop: 8,
        warnStops: 2,
        lateMinutes: 15,
        orderRoles: ["dono", "gerente", "motorista"],
        emailWithoutPush: true,
      },
      stops: leg === "ida" ? [parada(1, "Thor", "Ana", "10:00"), parada(2, "Rex", "Bruno", "10:08")] : [parada(1, "Thor", "Ana", "18:00")],
    });
  }
  if (path === "/transport/settings")
    return json({
      pickupStart: "07:00",
      pickupEnd: "08:00",
      returnStart: "15:00",
      returnEnd: "17:00",
      minutesPerStop: 8,
      warnStops: 2,
      lateMinutes: 15,
      orderRoles: ["dono", "gerente", "motorista"],
      emailWithoutPush: true,
    });
  if (metodo === "GET") return json([]);
  return json({});
}

import type {
  CodeRequested,
  ConfirmationAccess,
  CalendarItem,
  CalendarItemInput,
  CapacityException,
  CapacityExceptionEdit,
  CapacityExceptionInput,
  DayOccupancy,
  ProposalInput,
  Queue,
  RegisterPaymentInput,
  RequestView,
  CapacitySettings,
  AuthorizedInput,
  PetEditInput,
  CrechePainel,
  EntryInput,
  EntryPrep,
  EntryResult,
  ExitInput,
  DayStep,
  DriverInvite,
  DriverInviteInput,
  DriverListItem,
  ExitResult,
  ExitPrep,
  Hoje,
  HojeSearchHit,
  Pacotes,
  PetFicha,
  PetFilter,
  PetList,
  SellPackageInput,
  SellPackageResult,
  ReleaseInput,
  ReleaseResult,
  ReserveInput,
  ReservePet,
  ReserveResult,
  VagasDayDetail,
  VagasWeek,
  WaitEntry,
  WaitInput,
  Account,
  ClinicalFile,
  ClinicalPet,
  DueVaccine,
  MedicalRecord,
  PetHealth,
  PrescriptionDoc,
  RecordInput,
  Vaccination,
  VaccinationInput,
  Appointment,
  BookingSettings,
  TransportSettingsInput,
  TransportRoute,
  TransportLeg,
  ShopRules,
  ShopRulesInput,
  VaccineReminderInput,
  VaccineReminderSettings,
  BrandImageKind,
  AppointmentInput,
  AppointmentStatus,
  AppointmentUpdate,
  AuthResponse,
  Client,
  ClientDetail,
  ClientInput,
  ClientSupportCount,
  Pet,
  Dashboard,
  DiaryConfig,
  DiaryConfigKey,
  DiaryConfigReview,
  DiaryConfigState,
  DiarySummary,
  DiaryMoment,
  DiaryUntagResult,
  Financial,
  Employee,
  EmployeeInput,
  InviteAccept,
  InviteLink,
  InvitePreview,
  LoginInput,
  MarketingList,
  MarketingPhotoPolicy,
  MarketingTips,
  TipSegment,
  MarketingPost,
  MarketingPostCreateInput,
  MarketingPostUpdate,
  Me,
  Note,
  Page,
  Product,
  ProductInput,
  ProductUpdate,
  Report,
  Sale,
  SaleInput,
  Shop,
  ShopSettings,
  SignupInput,
  StockAdjust,
  SupportConversation,
  SupportReplyInput,
  SupportThread,
  TutorNotice,
  DiaryPost,
  DiarySettings,
  DiaryMedia,
  TranscriptionSettings,
  InstagramActionResult,
  InstagramConnectResult,
  InstagramSettings,
  InstagramStatus,
} from "@petsystem/contracts";
import type { NoticeInput, PetSizeInput, PlantaConfig, PlantaConfigInput, TurmaId, TurmasDay } from "@petsystem/contracts";
import type { CarStatus } from "@petsystem/contracts";
import type { CloseDayInput, CloseDayResult } from "@petsystem/contracts";
import { API_URL, ApiError, json, request, tokens } from "./http";

const qs = (params: Record<string, string | number | boolean | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "" && v !== false) s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
};

export const authApi = {
  login: (body: LoginInput) => request<AuthResponse>("/auth/login", json("POST", body)),
  requestCode: (email: string) => request<CodeRequested>("/auth/code", json("POST", { email })),
  verifyCode: (email: string, code: string) =>
    request<AuthResponse>("/auth/code/verify", json("POST", { email, code })),
  signup: (body: SignupInput) => request<AuthResponse>("/auth/signup", json("POST", body)),
  demo: () => request<AuthResponse>("/auth/demo", json("POST")),
  me: () => request<Me>("/auth/me"),
  logout: () => request<void>("/auth/logout", json("POST")),
  invitePreview: (token: string) => request<InvitePreview>(`/auth/invites/${encodeURIComponent(token)}`),
  acceptInvite: (body: InviteAccept) => request<AuthResponse>("/auth/invites/accept", json("POST", body)),
};

export const accountApi = {
  get: () => request<Account>("/account"),
  updateShop: (body: ShopSettings) => request<Shop>("/account/shop", json("PATCH", body)),
  updateBooking: (body: BookingSettings) => request<Shop>("/account/booking", json("PATCH", body)),
  updateTransport: (body: TransportSettingsInput) => request<Shop>("/account/transport", json("PATCH", body)),
  rules: () => request<ShopRules>("/account/rules"),
  confirmation: () => request<ConfirmationAccess>("/account/rules/confirmacao"),
  updateRules: (body: ShopRulesInput) => request<ShopRules>("/account/rules", json("PATCH", body)),
  changePlan: (plan: "basico" | "pro") => request<Shop>("/account/plan", json("POST", { plan })),
  invite: (role: "gerente" | "atendente") => request<InviteLink>("/account/invites", json("POST", { role })),
  revokeInvite: (id: string) => request<void>(`/account/invites/${id}`, json("DELETE")),
  changeRole: (id: string, role: "gerente" | "atendente") =>
    request<void>(`/account/members/${id}`, json("PATCH", { role })),
  removeMember: (id: string) => request<void>(`/account/members/${id}`, json("DELETE")),
};

export const brandApi = {
  /** Envia o logo ou a capa. A API compacta para WebP e devolve a loja com a URL nova. */
  upload: (kind: BrandImageKind, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Shop>(`/account/brand/${kind}`, { method: "POST", body });
  },
  remove: (kind: BrandImageKind) => request<Shop>(`/account/brand/${kind}`, json("DELETE")),
  /** `null` volta para a cor padrão do Pet System. */
  color: (colors: { brandColor: string | null; brandBarColor?: string | null; brandAccentColor?: string | null }) =>
    request<Shop>("/account/brand/color", json("PATCH", colors)),
};

export const diaryApi = {
  /** Limites de mídia da creche e se o armazenamento está ligado. */
  settings: () => request<DiarySettings>("/diary/settings"),
  list: (petId?: string) => request<DiaryPost[]>(`/diary${qs({ petId })}`),
  /** Sobe o post: fotos e vídeos no campo "files", pets em "petIds" (lista JSON) e legenda. */
  create: (files: File[], petIds: string[], caption: string, moment: DiaryMoment | null = null, audio: File | null = null) => {
    const body = new FormData();
    body.append("petIds", JSON.stringify(petIds));
    body.append("caption", caption);
    if (moment) body.append("moment", moment);
    for (const file of files) body.append("files", file);
    // O áudio gravado pela equipe vai num campo próprio (PET-234).
    if (audio) body.append("audio", audio);
    return request<DiaryPost>("/diary", { method: "POST", body });
  },
  /** Só o dono: liga ou desliga a transcrição dos áudios. Ligar exige confirmar o aviso. */
  setTranscription: (enabled: boolean) =>
    request<TranscriptionSettings>("/diary/transcription", json("PUT", enabled ? { enabled, acceptNotice: true } : { enabled })),
  /** A equipe corrige o texto transcrito de um áudio. */
  editTranscript: (mediaId: string, transcript: string) =>
    request<DiaryMedia>(`/diary/media/${mediaId}/transcript`, json("PATCH", { transcript })),
  /** PET-236: configuração de momentos e áudio (tela 18) e o passo de conferir antes de salvar. */
  config: () => request<DiaryConfigState>("/diary/config"),
  reviewConfig: (config: DiaryConfig) => request<DiaryConfigReview>("/diary/config/review", json("POST", { config })),
  saveConfig: (config: DiaryConfig, reviewed: DiaryConfigKey[]) => request<DiaryConfigState>("/diary/config", json("PUT", { config, reviewed })),
  /** PET-236: resumo do dia por pet (tela 04). Sem dia, vale hoje. */
  summary: (day?: string) => request<DiarySummary>(`/diary/summary${qs({ day })}`),
  remove: (id: string) => request<void>(`/diary/${id}`, json("DELETE")),
  /** Tira um pet do post; com o último pet, o post e os arquivos saem. */
  removePet: (id: string, petId: string) => request<DiaryUntagResult>(`/diary/${id}/pets/${petId}`, json("DELETE")),
};

/**
 * Instagram da creche (PET-13). A API nunca devolve o token da conexão; a tela só vê o estado,
 * a fila "para marcar" e o alerta de itens parados há mais de 2h.
 */
export const instagramApi = {
  status: () => request<InstagramStatus>("/instagram/status"),
  settings: () => request<InstagramSettings>("/instagram/settings"),
  setSettings: (intervalMinutes: number) =>
    request<InstagramSettings>("/instagram/settings", json("PATCH", { intervalMinutes })),
  connect: () => request<InstagramConnectResult>("/instagram/connect", json("POST", {})),
  disconnect: () => request<InstagramActionResult>("/instagram/connection", json("DELETE")),
  /** Marca um pet no item: o post nasce no diário e o tutor do pet vê. */
  mark: (id: string, petId: string) =>
    request<InstagramActionResult>(`/instagram/queue/${id}/mark`, json("POST", { petId })),
  /** Descarta sem marcar (só a dona): o item nunca chega ao tutor. */
  dismiss: (id: string) => request<InstagramActionResult>(`/instagram/queue/${id}`, json("DELETE")),
};

export const agendaApi = {
  list: (from: string, days = 1, employeeId?: string) =>
    request<Appointment[]>(`/appointments${qs({ from, days, employeeId })}`),
  get: (id: string) => request<Appointment>(`/appointments/${id}`),
  car: (id: string) => request<CarStatus>(`/appointments/${id}/car`),
  setCar: (id: string, state: "saiu" | "pegou" | "entregou") =>
    request<CarStatus>(`/appointments/${id}/car`, json("PATCH", { state })),
  create: (body: AppointmentInput) => request<Appointment>("/appointments", json("POST", body)),
  update: (id: string, body: AppointmentUpdate) => request<Appointment>(`/appointments/${id}`, json("PATCH", body)),
  setStatus: (id: string, status: AppointmentStatus) =>
    request<Appointment>(`/appointments/${id}/status`, json("POST", { status })),
  /** Foto do pet pronto (PET-235): multipart, campo "file". */
  photo: (id: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Appointment>(`/appointments/${id}/photo`, { method: "POST", body });
  },
  removePhoto: (id: string) => request<Appointment>(`/appointments/${id}/photo`, json("DELETE")),
};

export const productsApi = {
  list: (q: { q?: string; category?: string; lowStock?: boolean; includeInactive?: boolean } = {}) =>
    request<Product[]>(`/products${qs(q)}`),
  create: (body: ProductInput) => request<Product>("/products", json("POST", body)),
  update: (id: string, body: ProductUpdate) => request<Product>(`/products/${id}`, json("PATCH", body)),
  adjust: (id: string, body: StockAdjust) => request<Product>(`/products/${id}/stock`, json("POST", body)),
};

export const clientsApi = {
  list: (q = "") => request<Client[]>(`/clients${qs({ q })}`),
  get: (id: string) => request<ClientDetail>(`/clients/${id}`),
  create: (body: ClientInput) => request<Client>("/clients", json("POST", body)),
  update: (id: string, body: ClientInput) => request<Client>(`/clients/${id}`, json("PUT", body)),
  /** Conversas de atendimento da conta: a confirmação de exclusão mostra a contagem (PET-14). */
  supportCount: (id: string) => request<ClientSupportCount>(`/clients/${encodeURIComponent(id)}/support-count`),
  /** Envia ou troca a foto do pet (PET-35); devolve o pet com o link novo. */
  petPhoto: (petId: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Pet>(`/pets/${encodeURIComponent(petId)}/photo`, { method: "PUT", body });
  },
  /** Com conversas no atendimento a API pede confirmação explícita (`confirm`). */
  remove: (id: string, confirm = false) =>
    request<void>(`/clients/${encodeURIComponent(id)}${confirm ? "?confirm=true" : ""}`, json("DELETE")),
};

export const employeesApi = {
  list: () => request<Employee[]>("/employees"),
  create: (body: EmployeeInput) => request<Employee>("/employees", json("POST", body)),
  update: (id: string, body: EmployeeInput) => request<Employee>(`/employees/${id}`, json("PUT", body)),
};

/** Motoristas da loja (PET-195): só o dono lista e convida; o convite também gera o código novo. */
export const driversApi = {
  list: () => request<DriverListItem[]>("/account/drivers"),
  invite: (body: DriverInviteInput) => request<DriverInvite>("/account/drivers", json("POST", body)),
  reissue: (id: string) => request<DriverInvite>(`/account/drivers/${encodeURIComponent(id)}/code`, json("POST")),
};

export const salesApi = {
  list: (q: { days?: number; clientId?: string; page?: number; pageSize?: number } = {}) =>
    request<Page<Sale>>(`/sales${qs(q)}`),
  create: (body: SaleInput) => request<Sale>("/sales", json("POST", body)),
};

export const notesApi = {
  list: () => request<Note[]>("/notes"),
  create: (text: string, priority: Note["priority"]) => request<Note>("/notes", json("POST", { text, priority })),
  update: (id: string, body: Partial<Pick<Note, "text" | "done" | "priority">>) =>
    request<Note>(`/notes/${id}`, json("PATCH", body)),
  remove: (id: string) => request<void>(`/notes/${id}`, json("DELETE")),
};

export const calendarApi = {
  list: () => request<CalendarItem[]>("/calendario"),
  create: (body: CalendarItemInput) => request<CalendarItem>("/calendario", json("POST", body)),
  remove: (id: string) => request<void>(`/calendario/${id}`, json("DELETE")),
};

export const capacityApi = {
  occupancy: (from: string, days: number) => request<DayOccupancy[]>(`/capacity/occupancy?from=${from}&days=${days}`),
  exceptions: () => request<CapacityException[]>("/capacity/exceptions"),
  createException: (body: CapacityExceptionInput) =>
    request<CapacityException>("/capacity/exceptions", json("POST", body)),
  updateException: (id: string, body: CapacityExceptionEdit) =>
    request<CapacityException>(`/capacity/exceptions/${id}`, json("PATCH", body)),
  deleteException: (id: string) => request<void>(`/capacity/exceptions/${id}`, json("DELETE")),
  settings: () => request<CapacitySettings>("/capacity/settings"),
  setSettings: (body: Partial<CapacitySettings> & { confirm?: boolean }) =>
    request<CapacitySettings>("/capacity/settings", json("PATCH", body)),
};

export const crecheApi = {
  painel: () => request<CrechePainel>("/creche/painel"),
  hoje: (dia?: string) => request<Hoje>(dia ? `/creche/hoje?dia=${dia}` : "/creche/hoje"),
  busca: (q: string) => request<HojeSearchHit[]>(`/creche/busca?q=${encodeURIComponent(q)}`),
  entryPrep: (petId: string, appointmentId?: string) =>
    request<EntryPrep>(`/creche/entrada/${petId}${appointmentId ? `?appointmentId=${appointmentId}` : ""}`),
  entry: (body: EntryInput) => request<EntryResult>("/creche/entrada", json("POST", body)),
  exitPrep: (id: string) => request<ExitPrep>(`/creche/saida/${id}`),
  ready: (appointmentId: string) => request<ExitResult>("/creche/pronto", json("POST", { appointmentId })),
  undo: (appointmentId: string, step: DayStep) =>
    request<ExitResult>("/creche/desfazer", json("POST", { appointmentId, step })),
  setTerm: (petId: string, signedOn: string | null) =>
    request<{ petId: string }>(`/creche/termo/${petId}`, json("POST", { signedOn })),
  turmas: (day: string) => request<TurmasDay>(`/creche/turmas?day=${day}`),
  setSize: (petId: string, body: PetSizeInput) =>
    request<{ petId: string; turma: TurmaId | null }>(`/creche/pets/${petId}/porte`, json("PATCH", body)),
  planta: () => request<PlantaConfig>("/creche/planta"),
  savePlanta: (body: PlantaConfigInput) => request<PlantaConfig>("/creche/planta", json("PUT", body)),
  resetPlanta: () => request<PlantaConfig>("/creche/planta", { method: "DELETE" }),
  moveRoom: (appointmentId: string, roomKey: string | null) =>
    request<{ appointmentId: string; roomKey: string | null }>(
      `/creche/visitas/${appointmentId}/comodo`,
      json("PATCH", { roomKey }),
    ),
  pedidos: () => request<Queue>("/creche/pedidos"),
  desfazerPagamento: (id: string) => request<RequestView>(`/creche/pedidos/${id}/pagamento`, { method: "DELETE" }),
  registrarPagamento: (id: string, body: RegisterPaymentInput) =>
    request<RequestView>(`/creche/pedidos/${id}/pagamento`, json("POST", body)),
  confirmarPedido: (id: string, overbook = false) =>
    request<RequestView>(`/creche/pedidos/${id}/confirmar`, json("POST", { overbook })),
  mudarPedido: (id: string, body: ProposalInput) =>
    request<RequestView>(`/creche/pedidos/${id}/mudanca`, json("POST", body)),
  recusarPedido: (id: string, reason: string) =>
    request<RequestView>(`/creche/pedidos/${id}/recusar`, json("POST", { reason })),
  vagas: (from?: string) => request<VagasWeek>(`/creche/vagas${from ? `?from=${from}` : ""}`),
  vagasDay: (day: string) => request<VagasDayDetail>(`/creche/vagas/dia/${day}`),
  closeDay: (body: CloseDayInput) => request<CloseDayResult>("/creche/vagas/dia/fechar", json("POST", body)),
  reopenDay: (day: string) => request<{ day: string }>(`/creche/vagas/dia/${day}/reabrir`, json("POST", {})),
  vagasPet: (petId: string, day?: string, appointmentId?: string) =>
    request<ReservePet>(
      `/creche/vagas/pet/${petId}${day ? `?day=${day}${appointmentId ? `&appointmentId=${appointmentId}` : ""}` : ""}`,
    ),
  reserve: (body: ReserveInput) => request<ReserveResult>("/creche/vagas/reservar", json("POST", body)),
  release: (body: ReleaseInput) => request<ReleaseResult>("/creche/vagas/liberar", json("POST", body)),
  addWait: (body: WaitInput) => request<WaitEntry[]>("/creche/vagas/espera", json("POST", body)),
  removeWait: (id: string) => request<WaitEntry[]>(`/creche/vagas/espera/${id}`, { method: "DELETE" }),
  promote: (id: string, single = false, confirmOverCapacity = false, notify = false) =>
    request<ReserveResult>(`/creche/vagas/espera/${id}/reservar`, json("POST", { single, confirmOverCapacity, notify })),
  pets: (q: string, filter: PetFilter, page: number) =>
    request<PetList>(`/creche/pets${qs({ q, filter, page: String(page) })}`),
  ficha: (id: string) => request<PetFicha>(`/creche/pets/${id}`),
  /** Corrige pet e tutor pela ficha (PET-246); o que não vai na requisição não muda. */
  editPet: (id: string, body: PetEditInput) => request<PetFicha>(`/creche/pets/${id}`, json("PATCH", body)),
  /** Troca o endereço de busca do pet (PET-193): vazio volta a herdar o do tutor. */
  setPickup: (id: string, pickupAddress: string) =>
    request<PetFicha>(`/creche/pets/${id}/endereco`, json("PATCH", { pickupAddress })),
  addAuthorized: (id: string, body: AuthorizedInput) =>
    request<PetFicha>(`/creche/pets/${id}/autorizados`, json("POST", body)),
  removeAuthorized: (id: string, personId: string) =>
    request<PetFicha>(`/creche/pets/${id}/autorizados/${personId}`, { method: "DELETE" }),
  pacotes: () => request<Pacotes>("/creche/pacotes"),
  sellPackage: (body: SellPackageInput) => request<SellPackageResult>("/creche/pacotes/vender", json("POST", body)),
  exit: (body: ExitInput) => request<ExitResult>("/creche/saida", json("POST", body)),
};

export const transportApi = {
  route: (day: string, leg: TransportLeg) => request<TransportRoute>(`/transport/routes${qs({ day, leg })}`),
  reorder: (day: string, leg: TransportLeg, stopIds: string[]) =>
    request<TransportRoute>("/transport/routes/reorder", json("POST", { day, leg, stopIds })),
};

export const vaccineRemindersApi = {
  get: () => request<VaccineReminderSettings>("/vaccine-reminders"),
  update: (body: VaccineReminderInput) => request<VaccineReminderSettings>("/vaccine-reminders", json("PATCH", body)),
};

export const noticesApi = {
  list: () => request<TutorNotice[]>("/notices"),
  send: (body: NoticeInput) => request<TutorNotice>("/notices", json("POST", body)),
};

export const marketingApi = {
  list: () => request<MarketingList>("/marketing/posts"),
  create: (body: MarketingPostCreateInput) => request<MarketingPost>("/marketing/posts", json("POST", body)),
  update: (id: string, body: MarketingPostUpdate) =>
    request<MarketingPost>(`/marketing/posts/${id}`, json("PATCH", body)),
  render: (id: string) => request<MarketingPost>(`/marketing/posts/${id}/render`, json("POST")),
  /** A foto opcional do post (multipart, campo "file"). */
  photo: (id: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<MarketingPost>(`/marketing/posts/${id}/photo`, { method: "POST", body });
  },
  removePhoto: (id: string) => request<MarketingPost>(`/marketing/posts/${id}/photo`, json("DELETE")),
  /**
   * Exportação: baixa a imagem (PNG) e lê a legenda dos cabeçalhos (base64) para copiar.
   * A API manda a legenda em base64 porque cabeçalho HTTP só leva ASCII.
   */
  exportPost: async (id: string): Promise<{ image: Blob; caption: string }> => {
    const headers = new Headers();
    const token = tokens.access();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(`${API_URL}/v1/marketing/posts/${id}/export`, { headers });
    if (!res.ok) throw new ApiError(res.status, "UNKNOWN", "Não foi possível exportar o post.");
    const caption = decodeBase64(res.headers.get("x-marketing-caption") ?? "");
    return { image: await res.blob(), caption };
  },
  markPublished: (id: string) => request<MarketingPost>(`/marketing/posts/${id}/published`, json("POST")),
  schedule: (id: string, preview: string, scheduledAt: string) =>
    request<MarketingPost>(`/marketing/posts/${id}/schedule`, json("POST", { preview, scheduledAt })),
  photoPolicy: () => request<MarketingPhotoPolicy>("/marketing/posts/photo-policy"),
  /** Dica da semana (só dono e gerente); a API responde 403 para atendente. */
  tips: (segment?: TipSegment) => request<MarketingTips>(`/marketing/dicas${segment ? `?segmento=${segment}` : ""}`),
};

const decodeBase64 = (value: string): string => {
  if (!value) return "";
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/**
 * Atendimento "Fale com a creche" (PET-14): a caixa de entrada e as conversas, só para
 * dono e gerente (a API responde 403 para atendente).
 */
export const supportApi = {
  list: () => request<SupportConversation[]>("/support/conversations"),
  thread: (id: string) => request<SupportThread>(`/support/conversations/${encodeURIComponent(id)}`),
  reply: (id: string, body: string) =>
    request<SupportThread>(
      `/support/conversations/${encodeURIComponent(id)}/reply`,
      json("POST", { body } satisfies SupportReplyInput),
    ),
};

export const reportsApi = {
  dashboard: () => request<Dashboard>("/dashboard"),
  report: (days: number) => request<Report>(`/reports?days=${days}`),
  financial: (period: Financial["period"]) => request<Financial>(`/financial?period=${period}`),
};

export const clinicApi = {
  file: (petId: string) => request<ClinicalFile>(`/pets/${petId}/clinical`),
  updateHealth: (petId: string, body: PetHealth) => request<ClinicalPet>(`/pets/${petId}/health`, json("PATCH", body)),
  createRecord: (petId: string, body: RecordInput) =>
    request<MedicalRecord>(`/pets/${petId}/records`, json("POST", body)),
  updateRecord: (id: string, body: RecordInput) => request<MedicalRecord>(`/records/${id}`, json("PUT", body)),
  prescription: (id: string) => request<PrescriptionDoc>(`/records/${id}/prescription`),
  addVaccination: (petId: string, body: VaccinationInput) =>
    request<Vaccination>(`/pets/${petId}/vaccinations`, json("POST", body)),
  removeVaccination: (id: string) => request<void>(`/vaccinations/${id}`, json("DELETE")),
  due: (days = 30) => request<DueVaccine[]>(`/vaccinations/due?days=${days}`),
};

import type {
  CalendarItem,
  PublicShop,
  PublicShopEntry,
  Quote,
  QuoteInput,
  QuoteOptions,
  RequestView,
  TutorRequests,
  AssistantThread,
  TutorConversation,
  TutorDiaryPost,
  TutorPetDay,
  Slots,
  TutorBookingInput,
  TutorMe,
  TutorProfileInput,
  TutorSession,
} from "@petsystem/contracts";
import type { CarStatus, PushKey } from "@petsystem/contracts";
import { API_URL, ApiError } from "./http";

/**
 * Cliente do portal do tutor. O token é outro (só serve no portal) e fica guardado por loja, para
 * a mesma pessoa poder ser cliente de duas lojas sem misturar.
 */
const key = (slug: string) => `petsystem.tutor.${slug}`;
export const tutorToken = {
  get: (slug: string) => (typeof window === "undefined" ? null : localStorage.getItem(key(slug))),
  set: (slug: string, token: string) => localStorage.setItem(key(slug), token),
  clear: (slug: string) => localStorage.removeItem(key(slug)),
};

/** Última loja aberta no aparelho: o app instalado abre em /portal/ sem ?loja e usa esta. */
const LAST_SHOP_KEY = "ps.portal.lastShop";
export const lastShop = {
  get: (): string => {
    try {
      return typeof window === "undefined" ? "" : (localStorage.getItem(LAST_SHOP_KEY) ?? "");
    } catch {
      return "";
    }
  },
  set: (slug: string) => {
    try {
      localStorage.setItem(LAST_SHOP_KEY, slug);
    } catch {
      /* armazenamento indisponível: o portal só não lembra a loja */
    }
  },
};

async function call<T>(path: string, init: RequestInit & { slug?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const token = init.slug ? tutorToken.get(init.slug) : null;
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "NETWORK", "Sem conexão. Confira a internet e tente de novo.");
  }
  const text = await res.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  if (!res.ok) {
    if (res.status === 401 && init.slug) tutorToken.clear(init.slug);
    throw new ApiError(
      res.status,
      String(body?.code ?? "UNKNOWN"),
      String(body?.message ?? "Algo deu errado."),
      body?.details as Record<string, unknown> | undefined,
    );
  }
  return body as T;
}

const post = (body?: unknown): RequestInit => ({
  method: "POST",
  body: body === undefined ? undefined : JSON.stringify(body),
});

const put = (body?: unknown): RequestInit => ({
  method: "PUT",
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const publicApi = {
  entry: (slug: string) => call<PublicShopEntry>(`/public/shops/${encodeURIComponent(slug)}/entrada`),
  shop: (slug: string) => call<PublicShop>(`/public/shops/${encodeURIComponent(slug)}`),
  slots: (slug: string, serviceId: string, day: string) =>
    call<Slots>(`/public/shops/${encodeURIComponent(slug)}/slots?serviceId=${serviceId}&day=${day}`),
  requestCode: (slug: string, email: string) =>
    call<{ ok: true }>(`/public/shops/${encodeURIComponent(slug)}/code`, post({ email })),
  verify: (slug: string, email: string, code: string) =>
    call<TutorSession>(`/public/shops/${encodeURIComponent(slug)}/verify`, post({ email, code })),
  demo: (slug: string) => call<TutorSession>(`/public/shops/${encodeURIComponent(slug)}/demo`, post()),
};

export const tutorApi = {
  me: (slug: string) => call<TutorMe>("/tutor/me", { slug }),
  /** Carro de hoje: estado, previsão e atraso (PET-197). */
  car: (slug: string) => call<CarStatus[]>("/tutor/transport/car", { slug }),
  /** Avisos no celular (PET-206 guarda, PET-197 envia). */
  pushKey: (slug: string) => call<PushKey>("/tutor/push/chave", { slug }),
  pushSubscribe: (slug: string, body: PushSubscriptionJSON) => call<unknown>("/tutor/push/inscricoes", { ...post(body), slug }),
  /** Diário de fotos e vídeos dos pets do tutor (só leitura). */
  calendar: (slug: string) => call<CalendarItem[]>("/tutor/calendar", { slug }),
  /** Dia aberto do pet (PET-232): posts do dia por momento e faixa de estado. */
  diaryDay: (slug: string, petId: string, day?: string) =>
    call<TutorPetDay>(`/tutor/diary/day?petId=${encodeURIComponent(petId)}${day ? `&day=${encodeURIComponent(day)}` : ""}`, { slug }),
  diary: (slug: string, petId?: string) =>
    call<TutorDiaryPost[]>(`/tutor/diary${petId ? `?petId=${encodeURIComponent(petId)}` : ""}`, { slug }),
  profile: (slug: string, body: TutorProfileInput) => call<TutorSession>("/tutor/profile", { ...post(body), slug }),
  addPet: (slug: string, body: { name: string; species: "cao" | "gato" | "outro"; breed: string }) =>
    call<TutorMe>("/tutor/pets", { ...post(body), slug }),
  /** Edita só o endereço de busca do tutor (PET-193); sem campo por pet. */
  pickupAddress: (slug: string, pickupAddress: string) =>
    call<TutorMe>("/tutor/pickup-address", { ...put({ pickupAddress }), slug }),
  /** Envia ou troca a foto de um pet do tutor (PET-35). */
  petPhoto: (slug: string, petId: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return call<TutorMe>(`/tutor/pets/${petId}/photo`, { method: "PUT", body, slug });
  },
  book: (slug: string, body: TutorBookingInput) => call<TutorMe>("/tutor/appointments", { ...post(body), slug }),
  cancel: (slug: string, id: string) => call<TutorMe>(`/tutor/appointments/${id}/cancel`, { ...post(), slug }),
  /** Link novo (10 minutos) da foto do banho (PET-235). */
  appointmentPhoto: (slug: string, id: string) =>
    call<{ photoUrl: string }>(`/tutor/appointments/${id}/photo`, { slug }),
  /** Assistente de IA do portal (PET-36): histórico e nova pergunta. */
  assistant: {
    thread: (slug: string) => call<AssistantThread>("/tutor/assistant", { slug }),
    ask: (slug: string, body: string) => call<AssistantThread>("/tutor/assistant/messages", { ...post({ body }), slug }),
  },
  /** "Fale com a creche" (PET-14): a conversa do tutor com a creche, no canal do portal. */
  support: {
    thread: (slug: string) => call<TutorConversation>("/tutor/support", { slug }),
    send: (slug: string, body: string) =>
      call<TutorConversation>("/tutor/support/messages", { ...post({ body }), slug }),
  },
};

/** Orçamento e pedidos de reserva do tutor (PET-33). */
export const requestsApi = {
  options: (slug: string) => call<QuoteOptions>("/tutor/reservas/opcoes", { slug }),
  quote: (slug: string, body: QuoteInput) => call<Quote>("/tutor/reservas/orcamento", { ...post(body), slug }),
  send: (slug: string, body: QuoteInput) => call<RequestView>("/tutor/reservas/pedidos", { ...post(body), slug }),
  list: (slug: string) => call<TutorRequests>("/tutor/reservas/pedidos", { slug }),
  accept: (slug: string, id: string) => call<RequestView>(`/tutor/reservas/pedidos/${id}/aceitar`, { ...post(), slug }),
  refuse: (slug: string, id: string) => call<RequestView>(`/tutor/reservas/pedidos/${id}/recusar`, { ...post(), slug }),
  cancel: (slug: string, id: string) =>
    call<RequestView>(`/tutor/reservas/pedidos/${id}/cancelar`, { ...post(), slug }),
};

import type { DriverRouteToday, DriverSession, TransportLeg, TransportRoute } from "@petsystem/contracts";
import { maskPhone } from "@petsystem/contracts";
import { API_URL, ApiError } from "./http";

/**
 * Cliente do motorista (PET-195). O token é só do motorista, guardado por loja, e só abre a rota do
 * dia. Fica separado da sessão da loja e do portal do tutor.
 */
const key = (slug: string) => `petsystem.driver.${slug}`;
export const driverToken = {
  get: (slug: string) => (typeof window === "undefined" ? null : localStorage.getItem(key(slug))),
  set: (slug: string, token: string) => localStorage.setItem(key(slug), token),
  clear: (slug: string) => localStorage.removeItem(key(slug)),
};

async function call<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (init.token) headers.set("Authorization", `Bearer ${init.token}`);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "NETWORK", "Sem conexão. Confira a internet e tente de novo.");
  }
  const text = await res.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  if (!res.ok) throw new ApiError(res.status, String(body?.code ?? "UNKNOWN"), String(body?.message ?? "Algo deu errado."));
  return body as T;
}

export const driverApi = {
  verify: (slug: string, phone: string, code: string) =>
    call<DriverSession>(`/public/shops/${encodeURIComponent(slug)}/driver/verify`, {
      method: "POST",
      body: JSON.stringify({ phone, code }),
    }),
  today: (token: string) => call<DriverRouteToday>("/driver/route/today", { token }),
  /** "Saí da creche": só grava a hora da saída da perna. */
  depart: (token: string, leg: TransportLeg) =>
    call<TransportRoute>("/driver/departure", { token, method: "POST", body: JSON.stringify({ leg }) }),
  /** Um toque por parada: peguei (ida), entreguei (volta) ou pulada, esta com o motivo. */
  mark: (token: string, id: string, status: "peguei" | "entreguei" | "pulada", reason?: string) =>
    call<TransportRoute>(`/driver/stops/${id}`, {
      token,
      method: "PATCH",
      body: JSON.stringify(reason ? { status, reason } : { status }),
    }),
};

/** Abre o endereço (texto livre, sem GPS nem geocodificação) no app de mapas do celular. */
export const mapsUrl = (address: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** Telefone para a tela de entrada: 4 últimos dígitos à vista, como "(11) 9····-4321". */
export function phoneForDisplay(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length < 10) return maskPhone(d);
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  const first = rest.length === 9 ? "9" : rest.slice(0, 1);
  return `(${ddd}) ${first}····-${rest.slice(-4)}`;
}

/**
 * Link de entrada que a creche manda pelo WhatsApp. Telefone e nome vão depois do `#`: o fragmento
 * não chega ao servidor, então não fica em log de acesso.
 */
export function driverEntryUrl(origin: string, slug: string, phone: string, name: string): string {
  const frag = new URLSearchParams({ t: phone, n: name }).toString();
  return `${origin}/motorista/?loja=${encodeURIComponent(slug)}#${frag}`;
}

/** Mensagem pronta com o código e o endereço da tela de entrada (envio manual, sem automação). */
export function driverWhatsappUrl(shopName: string, driverName: string, phone: string, code: string, entryUrl: string): string {
  const first = driverName.trim().split(/\s+/)[0] ?? driverName;
  const text =
    `Oi, ${first}! Aqui é da ${shopName}. Seu código para ver a rota do dia é ${code} (vale por 10 minutos, uso único). ` +
    `Digite em: ${entryUrl}`;
  return `https://wa.me/55${phone}?text=${encodeURIComponent(text)}`;
}

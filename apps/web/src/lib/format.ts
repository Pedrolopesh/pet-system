import { brl } from "@petsystem/contracts";

export { brl };

/**
 * Valor de dinheiro em um KPI (PET-65): o separador entre "R$" e o número (NBSP ou espaço
 * estreito do Intl) vira inseparável, para o valor ficar em uma linha na menor largura
 * suportada (1024 px).
 */
export function kpiBrl(cents: number): string {
  return brl(cents).replace(/[\u00a0\u202f ]/g, "\u00a0");
}

const DATE = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" });
const DATETIME = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });

export const shortDate = (iso: string) => DATE.format(new Date(iso)).replace(".", "");
export const dateTime = (iso: string) => DATETIME.format(new Date(iso));

/** "hoje, 14:20", "ontem, 09:10" ou "12/11, 18:00". */
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => x.toLocaleDateString("pt-BR");
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(now)) return `hoje, ${TIME.format(d)}`;
  if (day(d) === day(yesterday)) return `ontem, ${TIME.format(d)}`;
  // Monta pelas partes: alguns navegadores põem ponto ou vírgula a mais no texto pronto ("25/12., 15:51").
  const p = Object.fromEntries(DATETIME.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}, ${TIME.format(d)}`;
}

/** "Hoje, 12h30", "Ontem, 18h" ou "12/11, 18h" (Mensagens, ESTILO-A2 · 09). */
export function messageWhen(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  const day = (x: Date) => x.toLocaleDateString("pt-BR");
  const h = d.getHours();
  const m = d.getMinutes();
  const hora = m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  if (day(d) === day(new Date(now))) return `Hoje, ${hora}`;
  if (day(d) === day(new Date(now - 86_400_000))) return `Ontem, ${hora}`;
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}, ${hora}`;
}

/** Rótulo curto de um dia YYYY-MM-DD para gráficos ("seg 10"). */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAY.format(d).replace(".", "")} ${d.getUTCDate()}`;
}

export function phone(digits: string): string {
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return digits;
}

/** Iniciais de duas palavras; pontuação solta ("ABC - Centro") não conta como palavra. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((c): c is string => Boolean(c))
    .slice(0, 2)
    .map((c) => c.toUpperCase())
    .join("");

export const percent = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

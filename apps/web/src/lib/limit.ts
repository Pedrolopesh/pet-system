import type { CapacitySettings } from "@petsystem/contracts";
import { ERROR_CODES } from "@petsystem/contracts";
import { capacityApi } from "@/lib/api";
import { ApiError } from "@/lib/http";

export type LimitParse = { ok: true; value: number | null } | { ok: false; message: string };

/**
 * Lê o campo de limite. Vazio quer dizer "sem limite" (a API pede confirmação se havia um);
 * texto ou número quebrado não vira 0: devolve o aviso para mostrar junto do campo.
 */
export function parseLimit(raw: string, label: string): LimitParse {
  const v = raw.trim();
  if (v === "") return { ok: true, value: null };
  if (!/^\d+$/.test(v))
    return { ok: false, message: `${label}: digite só o número de vagas (ex.: 20), ou deixe vazio para ficar sem limite.` };
  const n = Number(v);
  if (n > 10_000) return { ok: false, message: `${label}: o máximo é 10.000 vagas.` };
  return { ok: true, value: n };
}

/** Salva os limites; se a API pedir confirmação (tirar limite ou zerar), pergunta e tenta de novo. */
export async function saveLimits(body: Partial<CapacitySettings>): Promise<boolean> {
  try {
    await capacityApi.setSettings(body);
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.code === ERROR_CODES.CONFIRM_REQUIRED) {
      if (!window.confirm(e.message)) return false;
      await capacityApi.setSettings({ ...body, confirm: true });
      return true;
    }
    throw e;
  }
}

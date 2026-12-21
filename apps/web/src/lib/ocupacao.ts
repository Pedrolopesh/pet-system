import type { Appointment } from "@petsystem/contracts";
import { addDays, toDay } from "@/lib/dates";

/** Janela fixa do painel da creche: hoje + 6 dias à frente (PET-107). */
export const OCCUPANCY_DAYS = 7;

/** Cancelado e faltou liberam a vaga; os demais status contam como ocupação. */
export const FREE_STATUSES: ReadonlyArray<Appointment["status"]> = ["cancelado", "faltou"];

export type OccupancyDay = { day: string; count: number };

/** Conta atendimentos por dia local, nos 7 dias a partir de `from` (YYYY-MM-DD). */
export function occupancyByDay(items: Appointment[], from: string): OccupancyDay[] {
  const days = Array.from({ length: OCCUPANCY_DAYS }, (_, i) => addDays(from, i));
  const counts = new Map(days.map((d) => [d, 0]));
  for (const a of items) {
    if (FREE_STATUSES.includes(a.status)) continue;
    const day = toDay(new Date(a.startsAt));
    if (counts.has(day)) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return days.map((day) => ({ day, count: counts.get(day) ?? 0 }));
}

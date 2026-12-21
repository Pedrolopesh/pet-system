import type { Appointment } from "@petsystem/contracts";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, toDay } from "@/lib/dates";
import { occupancyByDay } from "@/lib/ocupacao";

const today = toDay(new Date());
const appt = (status: string, day = today, i = 0) =>
  ({ id: `${day}-${status}-${i}`, status, startsAt: `${day}T12:00:00`, endsAt: `${day}T13:00:00` }) as unknown as Appointment;

let items: Appointment[] = [];
const list = vi.fn(async (_from: string, days = 1) => (days === 7 ? items : []));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina Costa", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: (from: string, days?: number) => list(from, days) },
  notesApi: { list: vi.fn(async () => []) },
  noticesApi: { list: vi.fn(async () => []), send: vi.fn() },
  reportsApi: { dashboard: vi.fn(async () => null) },
  clinicApi: { due: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  employeesApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  salesApi: { list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 15 })) },
}));

import DashboardPage from "@/app/app/page";

afterEach(cleanup);

describe("PET-107 ocupação dos próximos 7 dias", () => {
  it("20 ocupados com 18 agendados + 2 confirmados; cancelar 1 agendado leva a 19", () => {
    const base = [...Array.from({ length: 18 }, (_, i) => appt("agendado", today, i)), appt("confirmado", today, 0), appt("confirmado", today, 1)];
    expect(occupancyByDay(base, today)[0]?.count).toBe(20);
    const after = [appt("cancelado", today, 99), ...base.slice(1)];
    expect(occupancyByDay(after, today)[0]?.count).toBe(19);
  });

  it("conta agendado, confirmado, em atendimento, pronto e concluído; cancelado e faltou não entram", () => {
    const counted = ["agendado", "confirmado", "em_atendimento", "pronto", "concluido"].map((s) => appt(s));
    const free = [appt("cancelado"), appt("faltou"), appt("cancelado", addDays(today, 6)), appt("faltou", addDays(today, 3))];
    const r = occupancyByDay([...counted, ...free], today);
    expect(r[0]?.count).toBe(5);
    expect(r[3]?.count).toBe(0);
    expect(r[6]?.count).toBe(0);
  });

  it("mostra exatamente 7 dias: hoje + 6; dia 7 à frente fica de fora", () => {
    const r = occupancyByDay([appt("agendado", addDays(today, 6)), appt("agendado", addDays(today, 7))], today);
    expect(r).toHaveLength(7);
    expect(r.map((d) => d.day)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(today, i)));
    expect(r[6]?.count).toBe(1);
  });

  it("o painel da creche traz o cartão com 7 linhas e a nota sobre cancelados e faltas", async () => {
    items = [appt("agendado"), appt("confirmado"), appt("faltou")];
    const { container } = render(<DashboardPage />);
    expect(screen.getByText("Ocupação dos próximos 7 dias", { selector: "h3" })).toBeTruthy();
    await waitFor(() => expect(container.querySelectorAll(".occupancy li")).toHaveLength(7));
    const first = container.querySelector(".occupancy li");
    expect(first?.textContent).toContain("Hoje");
    expect(first?.textContent).toContain("2 atendimentos");
    expect(screen.getByText("Não contam atendimentos cancelados nem faltas.")).toBeTruthy();
    expect(list).toHaveBeenCalledWith(today, 7);
  });
});

import type { Appointment, Employee } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["petshop"], opensAt: "08:00", closesAt: "19:00" } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const emp = (id: string, name: string, role: string) => ({ id, name, role, active: true }) as unknown as Employee;
const CAIO = emp("e1", "Caio Martins", "banho");
const HELENA = emp("e2", "Dra. Helena Prado", "veterinario");

const NOW = new Date();
const at = (h: number, m = 0) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), h, m).toISOString();
const appt = (id: string, pet: string, h: number, e: Employee | null, name = "Banho e tosa"): Appointment =>
  ({
    id,
    status: "confirmado",
    startsAt: at(h),
    endsAt: at(h + 1),
    price: 0,
    notes: "",
    client: { id: "c1", name: "Ana", phone: "" },
    pet: { id: `p${id}`, name: pet, species: "cao", breed: "" },
    service: { id: "s1", name, serviceLine: "banho", occupiesSlot: false, serviceKind: "banho" },
    employee: e ? { id: e.id, name: e.name } : null,
    saleId: null,
    source: "balcao",
    withTransport: false,
    transportPrice: null,
    overCapacity: false,
    overCapacityBy: null,
    overCapacityAt: null,
  }) as unknown as Appointment;

const state = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => state.list) },
  employeesApi: { list: vi.fn(async () => [CAIO, HELENA]) },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: { turmas: vi.fn(async () => null) },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";

afterEach(cleanup);
const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-158 · Agenda da semana em grade", () => {
  it("a semana é uma grade de 7 dias por hora, com filtro por profissional", async () => {
    state.list = [appt("1", "Pingo", 10, CAIO), appt("2", "Maya", 10, HELENA, "Consulta")];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelectorAll(".week-grid .wk-appt").length).toBe(2));
    expect(container.querySelectorAll(".week-grid-dia").length).toBe(7);
    expect(container.querySelectorAll(".week-grid .hours span").length).toBeGreaterThan(10);
    const pros = within(getByRole("group", { name: "Profissional" }));
    expect(pros.getByRole("button", { name: "Todos" })).toBeTruthy();
    fireEvent.click(pros.getByRole("button", { name: "Caio Martins" }));
    await waitFor(() => expect(container.querySelectorAll(".week-grid .wk-appt").length).toBe(1));
    expect(container.querySelector(".week-grid .wk-appt")!.textContent).toContain("Pingo");
  });

  it("o bloco do serviço leva a cor do serviço e mostra nome, hora e profissional", async () => {
    state.list = [appt("1", "Pingo", 10, CAIO)];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid .wk-appt.wk-banho")).toBeTruthy());
    const b = container.querySelector(".week-grid .wk-appt")!;
    expect(b.textContent).toContain("Pingo");
    expect(b.textContent).toContain("10:00");
    expect(b.textContent).toContain("Caio Martins");
  });

  it("semana sem atendimento mostra o estado vazio uma vez, na grade", async () => {
    state.list = [];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelectorAll(".week-grid .grid-empty").length).toBe(1));
    expect(container.querySelector(".week-grid .grid-empty")!.textContent).toContain("Nenhum atendimento nesta semana");
  });

  it("estilos: grade só no computador, lista por dia no celular, bloco curto sem texto cortado, Creche sem espremer", () => {
    const app = css("app.css");
    expect(app).toMatch(/@media \(min-width: 961px\) \{\s*\.week \{\s*display: none;/);
    expect(app).toMatch(/@media \(max-width: 960px\) \{\s*\.week-grid \{\s*display: none;/);
    expect(app).toMatch(/\.wk-appt\[data-compacto="1"\] small \{\s*display: none;/);
    expect(app).toMatch(/\.lugares-turmas \{\s*grid-template-columns: repeat\(auto-fit, minmax\(170px, 1fr\)\);/);
    expect(app).toMatch(/\.week-pros \.chip \{\s*min-height: 44px;/);
  });
});

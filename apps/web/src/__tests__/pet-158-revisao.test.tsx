import type { Appointment } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"], opensAt: "08:00", closesAt: "19:00" } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const N = new Date();
const at = (h: number, dias = 0) => new Date(N.getFullYear(), N.getMonth(), N.getDate() + dias, h, 0).toISOString();
const base = { status: "confirmado", price: 0, notes: "", client: { id: "c", name: "Ana", phone: "" }, saleId: null, source: "balcao", withTransport: false, transportPrice: null, overCapacity: false, overCapacityBy: null, overCapacityAt: null, employee: null };
const diaria = { ...base, id: "d", startsAt: at(7), endsAt: at(17), pet: { id: "p1", name: "Thor", species: "cao", breed: "" }, service: { id: "s1", name: "Diária", serviceLine: "creche", occupiesSlot: true, serviceKind: "creche" } };
const hotel = { ...base, id: "h", startsAt: at(14), endsAt: at(12, 2), pet: { id: "p2", name: "Mimi", species: "gato", breed: "" }, service: { id: "s2", name: "Hospedagem", serviceLine: "hospedagem", occupiesSlot: true, serviceKind: "hotel" } };
const banho = { ...base, id: "b", startsAt: at(6), endsAt: at(7), pet: { id: "p3", name: "Pingo", species: "cao", breed: "" }, service: { id: "s3", name: "Banho", serviceLine: "banho", occupiesSlot: false, serviceKind: "banho" } };
const state = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => state.list) },
  employeesApi: { list: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: { turmas: vi.fn(async () => null) },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";

afterEach(cleanup);
const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-158 · revisão", () => {
  it("na semana, creche e hotel não entram na grade de horas: ficam na faixa do dia", async () => {
    state.list = [diaria, hotel] as unknown as Appointment[];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid-estadias")).toBeTruthy());
    expect(container.querySelectorAll(".week-grid .wk-appt").length).toBe(0);
    expect(container.querySelector(".week-grid-estadias")!.textContent).toContain("na creche");
    expect(container.querySelector(".week-grid-estadias")!.textContent).toContain("no hotel");
  });

  it("atendimento antes da abertura estica a grade e nunca fica acima do topo", async () => {
    state.list = [banho] as unknown as Appointment[];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid .wk-appt")).toBeTruthy());
    const top = parseFloat((container.querySelector(".week-grid .wk-appt") as HTMLElement).style.top);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(container.querySelector(".week-grid .hours")!.textContent).toContain("06:00");
  });

  it("a grade traz a régua de horas e o rótulo Hora no cabeçalho, também sem atendimentos", async () => {
    state.list = [];
    const { container, findAllByText } = render(<AgendaBoard />);
    await findAllByText(/Nenhum atendimento (hoje|neste dia)/);
    expect(container.querySelector(".day-grid .grid-hora")!.textContent).toBe("Hora");
    expect(container.querySelector(".day-grid .hours")!.textContent).toContain("08:00");
    expect(container.querySelectorAll(".day-grid .slot").length).toBeGreaterThan(10);
  });

  it("o CSS que vale: o bloco Creche é definido no design.css (carregado por último), com turmas que quebram linha", () => {
    const design = css("design.css");
    expect(design).not.toMatch(/\.lugares-turmas \{[^}]*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(design).toMatch(/\.lugares-turmas \{[^}]*repeat\(auto-fit, minmax\(170px, 1fr\)\)/);
    expect(design).toMatch(/\.lugares \{[^}]*minmax\(220px, 1fr\)/);
    expect(design).toMatch(/@media \(max-width: 900px\) \{\s*\.lugares \{\s*grid-template-columns: minmax\(0, 1fr\)/);
    expect(css("app.css")).not.toMatch(/^\.lugares(-turmas)? \{/m);
    expect(design).toMatch(/\.lugares-turma-cab \{[^}]*min-height: 36px/);
  });

  it("dia sem ninguém: a ocupação vira uma linha só, com o aviso dentro do bloco", () => {
    const design = css("design.css");
    expect(design).toMatch(/\.lugares\.vazio:not\(\.aberto\) > :not\(\.lugares-resumo\) \{\s*display: none;/);
    expect(css("app.css")).toMatch(/\.grid-empty \{[^}]*inset: 0 0 0 56px;/);
  });
});

import type { TransportRoute } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settings = {
  pickupStart: "07:00",
  pickupEnd: "08:00",
  returnStart: "15:00",
  returnEnd: "17:00",
  minutesPerStop: 8,
  warnStops: 2,
  lateMinutes: 15,
  orderRoles: ["dono", "gerente", "motorista"] as TransportRoute["settings"]["orderRoles"],
  emailWithoutPush: true,
  goEarly: true,
};
const stop = (id: string, petName: string, extra: Partial<TransportRoute["stops"][number]> = {}) => ({
  id,
  appointmentId: `appt-${id}`,
  position: 1,
  status: "pendente" as const,
  species: "cao" as const,
  address: "Rua A, 100",
  petName,
  clientName: "Tutor",
  estimatedAt: "2026-12-30T10:00:00.000Z",
  actualAt: null,
  skipReason: null,
  warn: false,
  late: false,
  ...extra,
});
const route = (leg: "ida" | "volta", stops: TransportRoute["stops"], suggested = true): TransportRoute => ({
  day: "2026-12-30",
  leg,
  suggested,
  departedAt: null,
  settings,
  stops,
});

let ida = route("ida", []);
let volta = route("volta", []);
vi.mock("@/lib/api", () => ({
  transportApi: {
    route: async (_d: string, leg: "ida" | "volta") => (leg === "ida" ? ida : volta),
    reorder: vi.fn(),
    markStop: vi.fn(),
  },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

import { RotaDoDia, dayTitle, rangeText } from "@/components/creche/RotaDoDia";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("PET-222 · Rota do dia igual ao desenho (PNGs 02 e 03)", () => {
  it("títulos, janela, botão do motorista e etiqueta Ordem sugerida com 1 parada", async () => {
    ida = route("ida", [stop("s1", "Thor")]);
    volta = route("volta", [stop("v1", "Thor")]);
    render(<RotaDoDia />);
    expect(await screen.findByRole("heading", { name: "Rota do dia" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ida · busca em casa" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Volta · entrega em casa" })).toBeTruthy();
    expect(screen.getByText("Janela 7h às 8h")).toBeTruthy();
    expect(screen.getByText("Janela 15h às 17h")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir no celular do motorista" })).toBeTruthy();
    expect(screen.getAllByText("Ordem sugerida")).toHaveLength(2);
    expect(screen.getAllByText("Próxima")).toHaveLength(2);
  });

  it("a etiqueta Ordem sugerida continua depois de a ordem ser ajustada", async () => {
    ida = route("ida", [stop("s1", "Thor")], false);
    volta = route("volta", []);
    render(<RotaDoDia />);
    await screen.findByRole("heading", { name: /Ida/ });
    expect(screen.getAllByText("Ordem sugerida")).toHaveLength(1);
  });

  it("arrastar mostra a linha de soltar com a posição e a previsão nova antes de soltar", async () => {
    ida = route("ida", [stop("s1", "Thor"), stop("s2", "Rex", { estimatedAt: "2026-12-30T10:15:00.000Z" })]);
    volta = route("volta", []);
    const { container } = render(<RotaDoDia />);
    await screen.findByRole("heading", { name: /Ida/ });
    const rows = container.querySelectorAll("li.rota-parada");
    fireEvent.dragStart(rows[1]!);
    fireEvent.dragOver(rows[0]!);
    const line = await screen.findByRole("status");
    expect(line.textContent).toMatch(/^Solte aqui: Rex vira 1ª, previsão \d{1,2}h\d{2} a \d{1,2}h\d{2}$/);
    expect(screen.getAllByText("Arrastando")).toHaveLength(1);
  });

  it("ao arrastar, a previsão das outras paradas é recalculada antes de soltar", async () => {
    ida = route("ida", [stop("s1", "Thor"), stop("s2", "Rex", { estimatedAt: "2026-12-30T10:15:00.000Z" })]);
    volta = route("volta", []);
    const { container } = render(<RotaDoDia />);
    await screen.findByRole("heading", { name: /Ida/ });
    const horas = () => Array.from(container.querySelectorAll(".rota-hora")).map((e) => e.textContent);
    const antes = horas();
    const rows = container.querySelectorAll("li.rota-parada");
    fireEvent.dragStart(rows[1]!);
    fireEvent.dragOver(rows[0]!);
    await screen.findByRole("status");
    const durante = horas();
    // Rex passa a 1º (janela 7h): Thor desce 8 minutos, para 7h08 a 7h16.
    expect(durante[0]).not.toBe(antes[0]);
    expect(durante[0]).toMatch(/7h08 a 7h16/);
    expect(durante[1]).toMatch(/7h00 a 7h08/);
  });

  it("dia sem transporte: um único aviso, sem lista, com saída para os dias da van", async () => {
    ida = route("ida", []);
    volta = route("volta", []);
    const { container } = render(<RotaDoDia />);
    expect(await screen.findByTestId("rota-sem-transporte")).toBeTruthy();
    expect(container.querySelectorAll("[data-testid='rota-sem-transporte']")).toHaveLength(1);
    expect(container.querySelectorAll("ol, li")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Ver dias da van" }).getAttribute("href")).toMatch(/^\/app\/vagas-por-dia\/?$/);
  });

  it("pet sem endereço ganha um aviso com a ação Adicionar endereço", async () => {
    ida = route("ida", [stop("s1", "Nina", { address: "" })]);
    volta = route("volta", [stop("v1", "Nina", { address: "", appointmentId: "appt-s1" })]);
    render(<RotaDoDia />);
    expect(await screen.findAllByText("Nina não tem endereço de busca")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Adicionar endereço" })).toBeTruthy();
  });

  it("formata a faixa de previsão e o título do dia", () => {
    expect(rangeText(null, 8)).toBeNull();
    expect(rangeText("2026-12-30T10:00:00.000Z", 8)).toMatch(/^\d{1,2}h00 a \d{1,2}h08$/);
    expect(dayTitle("2027-01-03")).toBe("Domingo, 3 de janeiro");
  });
});

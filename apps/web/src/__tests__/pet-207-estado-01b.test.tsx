import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "Patas & Cia", isDemo: false, businessTypes: ["petshop"] },
    },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

const api = vi.hoisted(() => ({ agenda: vi.fn() }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: api.agenda },
  notesApi: { list: vi.fn(async () => []), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  noticesApi: { list: vi.fn(async () => []), send: vi.fn() },
  reportsApi: {
    dashboard: vi.fn(async () => ({
      today: { revenue: 0, sales: 0 },
      month: { revenue: 0, sales: 0, averageTicket: 0 },
      clients: 2,
      lowStock: [],
      last14Days: [],
      recentSales: [],
    })),
  },
  clinicApi: { due: vi.fn(async () => []) },
}));

import DashboardPage from "@/app/app/page";

const at = (id: string, status: string, hours: number) => ({
  id,
  status,
  startsAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
  endsAt: new Date(Date.now() + (hours + 1) * 3_600_000).toISOString(),
  price: 0,
  notes: "",
  client: { id: "c", name: `Tutor ${id}`, phone: "" },
  pet: { id: `p${id}`, name: `Pet ${id}`, species: "cao", breed: "" },
  service: { id: "s", name: "Banho", serviceLine: "banho", occupiesSlot: false },
  employee: null,
  saleId: null,
  source: "balcao",
  withTransport: false,
  transportPrice: null,
  overCapacity: false,
  overCapacityBy: null,
  overCapacityAt: null,
});

beforeEach(() => localStorage.setItem("petsystem.guide.hidden", "1"));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe("PET-207 · Hoje: estado vazio 01b, ninguém chegou", () => {
  it("3 por vir e ninguém em atendimento ou pronto: mostra o 01b e a lista com os 3 esperados", async () => {
    api.agenda.mockResolvedValue([at("1", "confirmado", 1), at("2", "agendado", 2), at("3", "confirmado", 3)]);
    render(<DashboardPage />);
    const bloco = await screen.findByTestId("estado-01b");
    expect(within(bloco).getByText("Nenhum pet chegou ainda")).toBeTruthy();
    expect(document.querySelectorAll(".next-list li")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "Próximos atendimentos" })).toBeTruthy();
  });

  it("o 01b vem acima da lista e o botão Abrir agenda leva a /app/agenda/, sem criar nada", async () => {
    api.agenda.mockResolvedValue([at("1", "confirmado", 1)]);
    render(<DashboardPage />);
    const bloco = await screen.findByTestId("estado-01b");
    const lista = screen.getByRole("heading", { name: "Próximos atendimentos" });
    expect(bloco.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(bloco).getByRole("link", { name: "Abrir agenda" }).getAttribute("href")).toMatch(/^\/app\/agenda\/?$/);
    expect(within(bloco).queryByRole("button")).toBeNull();
  });

  it.each(["em_atendimento", "pronto"])("com 1 atendimento '%s' o 01b não aparece", async (status) => {
    api.agenda.mockResolvedValue([at("1", status, -1), at("2", "confirmado", 2)]);
    render(<DashboardPage />);
    await screen.findByRole("heading", { name: "Próximos atendimentos" });
    await screen.findByText("Pet 2");
    expect(screen.queryByTestId("estado-01b")).toBeNull();
  });

  it("cancelado não entra na conta: só cancelados por vir mostram 'Agenda livre', sem o 01b", async () => {
    api.agenda.mockResolvedValue([at("1", "cancelado", 1)]);
    render(<DashboardPage />);
    expect(await screen.findByText("Agenda livre pelo resto do dia")).toBeTruthy();
    expect(screen.queryByTestId("estado-01b")).toBeNull();
  });

  it("sem nenhum atendimento por vir: 'Agenda livre pelo resto do dia' e o 01b não aparece junto", async () => {
    api.agenda.mockResolvedValue([]);
    render(<DashboardPage />);
    expect(await screen.findByText("Agenda livre pelo resto do dia")).toBeTruthy();
    expect(screen.queryByTestId("estado-01b")).toBeNull();
  });

  it("o 01b usa só tokens do tema (--brand), sem cor fixa, e não cria rota nem menu", () => {
    const page = readFileSync(join(process.cwd(), "src/app/app/page.tsx"), "utf8");
    const trecho = page.slice(page.indexOf("PET-207 (01b)"), page.indexOf("Próximos atendimentos</h3>"));
    expect(trecho).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|style=\{\{[^}]*color/);
    expect(trecho).toContain('href="/app/agenda/"');
  });
});

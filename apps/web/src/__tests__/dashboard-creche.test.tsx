import type { Appointment, AppointmentStatus, Dashboard, DueVaccine, ServiceLine, Shop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina Costa", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: types } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const appt = (id: string, status: AppointmentStatus, line: ServiceLine): Appointment => {
  const start = new Date(Date.now() + 2 * 3_600_000);
  return {
    id,
    status,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 3_600_000).toISOString(),
    price: 0,
    notes: "",
    client: { id: "c1", name: "Ana Souza", phone: "" },
    pet: { id: "p1", name: "Thor", species: "cao", breed: "" },
    service: { id: "s1", name: "Diária", serviceLine: line, occupiesSlot: line !== "transporte" },
    employee: null,
    saleId: null,
    source: "balcao",
    withTransport: false,
    transportPrice: null,
    overCapacity: false,
    overCapacityBy: null,
    overCapacityAt: null,
  };
};

/** 6 atendimentos hoje: 3 confirmados nas linhas que contam, 1 confirmado de transporte, 1 agendado e 1 cancelado. */
const APPTS = [
  appt("1", "confirmado", "creche"),
  appt("2", "confirmado", "hospedagem"),
  appt("3", "confirmado", "creche"),
  appt("4", "confirmado", "transporte"),
  appt("5", "agendado", "creche"),
  appt("6", "cancelado", "creche"),
];
const DASH: Dashboard = {
  today: { revenue: 12_000, sales: 3 },
  month: { revenue: 500_000, sales: 40, averageTicket: 12_500 },
  clients: 8,
  lowStock: [{ id: "1", name: "Ração", stock: 2, minStock: 5 }],
  last14Days: [{ day: "2027-01-10", revenue: 30_000, sales: 4 }],
  recentSales: [],
};
const DUE: DueVaccine[] = [
  { id: "1", vaccine: "Raiva", nextDoseAt: "2027-01-20", overdue: false, pet: { id: "p1", name: "Thor", species: "cao" }, client: { id: "c1", name: "Ana", phone: "" } },
  { id: "2", vaccine: "Giárdia", nextDoseAt: "2027-01-05", overdue: true, pet: { id: "p2", name: "Mel", species: "cao" }, client: { id: "c2", name: "Bea", phone: "" } },
];

vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => APPTS) },
  notesApi: { list: vi.fn(async () => []), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  noticesApi: { list: vi.fn(async () => []), send: vi.fn() },
  reportsApi: { dashboard: vi.fn(async () => DASH) },
  clinicApi: { due: vi.fn(async () => DUE) },
  productsApi: { list: vi.fn(async () => []) },
  employeesApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  salesApi: { list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 15 })) },
}));

import DashboardPage from "@/app/app/page";

const stat = (container: HTMLElement, label: string): string | null => {
  const card = screen.queryByText(label)?.closest(".stat");
  return card ? card.querySelector(".stat-value")?.textContent ?? null : null;
};

beforeEach(() => {
  // o guia "primeiros passos" não entra no caminho do teste
  localStorage.setItem("petsystem.guide.hidden", "1");
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("painel da creche (PET-55)", () => {
  it("os cartões da V1: Atendimentos hoje de destaque, Diárias confirmadas e Vacinas em dia", async () => {
    types = ["creche"];
    const { container } = render(<DashboardPage />);
    expect(await screen.findByText("Atendimentos hoje")).toBeTruthy();
    // 5 atendimentos de hoje (o cancelado sai); as diárias: 3 confirmados em creche/hospedagem
    expect(stat(container, "Atendimentos hoje")).toBe("5");
    expect(stat(container, "Diárias confirmadas")).toBe("3");
    expect(stat(container, "Vacinas em dia")).toBe("2");
    expect(stat(container, "Receita no mês")).toBeTruthy();
    expect(container.querySelector(".stat.lead .stat-value")).toBeTruthy();
  });

  it("saem Vendas hoje e Estoque baixo; Vagas do dia não aparece (PET-4 ainda não existe)", async () => {
    types = ["creche"];
    render(<DashboardPage />);
    await screen.findByText("Atendimentos hoje");
    expect(screen.queryByText("Vendas hoje")).toBeNull();
    expect(screen.queryByText("Estoque baixo")).toBeNull();
    expect(screen.queryByText("Vagas do dia")).toBeNull();
  });

  it("saem Repor estoque e Últimas vendas: estoque é fora do escopo da V1 (PET-65)", async () => {
    types = ["creche"];
    render(<DashboardPage />);
    await screen.findByText("Atendimentos hoje");
    expect(screen.queryByText("Repor estoque")).toBeNull();
    expect(screen.queryByText("Últimas vendas")).toBeNull();
    expect(screen.queryByText("Estoque em dia")).toBeNull();
    expect(screen.queryByText("Nenhuma venda ainda")).toBeNull();
  });

  it("o KPI de dinheiro fica em uma linha: espaço inseparável entre R$ e o número (PET-65)", async () => {
    types = ["creche"];
    const { container } = render(<DashboardPage />);
    await screen.findByText("Atendimentos hoje");
    expect(stat(container, "Receita no mês")).toBe("R$\u00a05.000,00");
  });

  it("primeiro rolagem: saudação, Próximos atendimentos e Avisos da equipe; o resto vem no Ver mais", async () => {
    types = ["creche"];
    render(<DashboardPage />);
    expect(await screen.findByRole("heading", { name: /Marina/ })).toBeTruthy(); // saudação
    expect(screen.getByRole("heading", { name: "Próximos atendimentos" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Avisos da equipe" })).toBeTruthy();
    expect(screen.queryByText("Receita dos últimos 14 dias")).toBeNull();
    expect(screen.queryByText("Aviso aos tutores")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver mais" }));
    expect(screen.getByRole("heading", { name: "Receita dos últimos 14 dias" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Aviso aos tutores" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver menos" }));
    expect(screen.queryByText("Receita dos últimos 14 dias")).toBeNull();
  });
});

describe("painel de quem não tem creche", () => {
  it("pet shop: os cartões de sempre, sem os da creche e sem Ver mais", async () => {
    types = ["petshop"];
    render(<DashboardPage />);
    expect(await screen.findByText("Vendas hoje")).toBeTruthy();
    expect(screen.getByText("Estoque baixo")).toBeTruthy();
    expect(screen.getByText("Atendimentos hoje")).toBeTruthy();
    expect(screen.queryByText("Diárias confirmadas")).toBeNull();
    expect(screen.queryByText("Vacinas em dia")).toBeNull();
    expect(screen.getByRole("heading", { name: "Receita dos últimos 14 dias" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver mais" })).toBeNull();
  });

  it("pet shop e clínica: Repor estoque e Últimas vendas continuam no painel (PET-65)", async () => {
    for (const shop of [["petshop"], ["clinica"]] as Shop["businessTypes"][]) {
      types = shop;
      const { container, unmount } = render(<DashboardPage />);
      expect(await screen.findByRole("heading", { name: "Repor estoque" })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Últimas vendas" })).toBeTruthy();
      expect(stat(container, "Receita no mês")).toContain("R$");
      unmount();
    }
  });
});
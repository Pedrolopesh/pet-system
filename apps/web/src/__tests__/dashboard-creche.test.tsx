import type { Appointment, AppointmentStatus, Dashboard, DueVaccine, ServiceLine, Shop } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

import { clinicApi, notesApi } from "@/lib/api";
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
  it("os dois números da V1: Atendimentos hoje de destaque e Vacinas em dia (PET-61)", async () => {
    types = ["creche"];
    const { container } = render(<DashboardPage />);
    expect(await screen.findByText("Atendimentos hoje")).toBeTruthy();
    // 5 atendimentos de hoje (o cancelado sai); a carteira traz 2 vacinas nos próximos 30 dias
    expect(stat(container, "Atendimentos hoje")).toBe("5");
    expect(stat(container, "Vacinas em dia")).toBe("2");
    // "Atendimentos hoje" é o destaque e o cartão de vacinas fica menor
    expect(container.querySelector(".stat.lead .stat-value")).toBeTruthy();
    expect(container.querySelectorAll(".stats .stat")).toHaveLength(2);
    const lead = container.querySelector(".stat.lead")!;
    const vacinas = Array.from(container.querySelectorAll(".stats .stat")).find((s) => s.textContent?.includes("Vacinas em dia"))!;
    expect(lead.classList.contains("lead")).toBe(true);
    expect(vacinas.classList.contains("lead")).toBe(false);
  });

  it("saem do painel da creche: Vendas hoje, Receita no mês, Estoque baixo, Diárias e Vagas", async () => {
    types = ["creche"];
    render(<DashboardPage />);
    await screen.findByText("Atendimentos hoje");
    for (const l of ["Vendas hoje", "Receita no mês", "Estoque baixo", "Diárias confirmadas", "Vagas do dia"]) {
      expect(screen.queryByText(l)).toBeNull();
    }
  });

  it("o cartão de vacinas conta a carteira inteira, mostra 0 sem vacina e não abre nada", async () => {
    types = ["creche"];
    // sem vacina cadastrada: a rota devolve lista vazia e o cartão mostra 0
    vi.mocked(clinicApi.due).mockResolvedValueOnce([]);
    const { container } = render(<DashboardPage />);
    expect(await screen.findByText("Vacinas em dia")).toBeTruthy();
    expect(stat(container, "Vacinas em dia")).toBe("0");
    const cartao = screen.getByText("Vacinas em dia").closest(".stat")!;
    expect(cartao.querySelector("a, button")).toBeNull();
    // a contagem é a da rota /v1/vaccinations/due?days=30
    expect(clinicApi.due).toHaveBeenLastCalledWith(30);
  });

  it("se a rota de vacinas falhar o cartão mostra traço e o painel fica de pé", async () => {
    types = ["creche"];
    vi.mocked(clinicApi.due).mockRejectedValueOnce(new Error("500"));
    const { container } = render(<DashboardPage />);
    expect(await screen.findByText("Atendimentos hoje")).toBeTruthy();
    expect(stat(container, "Vacinas em dia")).toBe("—");
    // o resto do painel continua funcionando
    expect(screen.getByRole("heading", { name: "Próximos atendimentos" })).toBeTruthy();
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
    // PET-61 tirou o dinheiro do painel da creche; o KPI continua no painel de quem tem pet shop
    types = ["petshop"];
    const { container } = render(<DashboardPage />);
    await screen.findByText("Vendas hoje");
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
  it("pet shop: os cartões de sempre, sem os da creche e o resto atrás do Ver mais", async () => {
    types = ["petshop"];
    render(<DashboardPage />);
    expect(await screen.findByText("Vendas hoje")).toBeTruthy();
    expect(screen.getByText("Estoque baixo")).toBeTruthy();
    expect(screen.getByText("Atendimentos hoje")).toBeTruthy();
    expect(screen.queryByText("Diárias confirmadas")).toBeNull();
    expect(screen.queryByText("Vacinas em dia")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver mais" }));
    expect(await screen.findByRole("heading", { name: "Receita dos últimos 14 dias" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver menos" })).toBeTruthy();
  });

  it("pet shop e clínica: Repor estoque e Últimas vendas continuam no painel (PET-65)", async () => {
    for (const shop of [["petshop"], ["clinica"]] as Shop["businessTypes"][]) {
      types = shop;
      const { container, unmount } = render(<DashboardPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Ver mais" }));
      expect(await screen.findByRole("heading", { name: "Repor estoque" })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Últimas vendas" })).toBeTruthy();
      expect(stat(container, "Receita no mês")).toContain("R$");
      unmount();
    }
  });
});

describe("correção de UX da revisão 95ec640 (PET-82)", () => {
  it("a saudação tem espaço depois da vírgula no painel da creche, em todas as larguras", async () => {
    types = ["creche"];
    render(<DashboardPage />);
    const heading = await screen.findByRole("heading", { name: /Marina/ });
    expect(heading.textContent).toMatch(/^(Bom dia|Boa tarde|Boa noite), Marina!$/);
  });

  it("a saudação tem espaço depois da vírgula no painel de quem não tem creche", async () => {
    types = ["petshop"];
    render(<DashboardPage />);
    const heading = await screen.findByRole("heading", { name: /Marina/ });
    expect(heading.textContent).toMatch(/^(Bom dia|Boa tarde|Boa noite), Marina!$/);
  });

  it("a linha de avisos: campo em linha própria, seletor com rótulo visível e botão '+ Aviso'", async () => {
    types = ["creche"];
    const { container } = render(<DashboardPage />);
    await screen.findByText("Avisos da equipe");
    // placeholder curto que cabe no campo
    expect(container.querySelector('input[aria-label="Novo aviso"]')?.getAttribute("placeholder")).toBe("Ex.: ligar para o fornecedor");
    // rótulo visível no seletor de prioridade (não só aria-label)
    const rotulo = screen.getByText("Prioridade");
    expect(rotulo.tagName).toBe("SPAN");
    expect(rotulo.closest("label")?.querySelector("select")).toBeTruthy();
    // botão nomeado, com o texto visível
    expect(screen.getByRole("button", { name: "+ Aviso" })).toBeTruthy();
  });

  it("o botão '+ Aviso' continua criando o aviso com a prioridade escolhida", async () => {
    types = ["creche"];
    vi.mocked(notesApi.create).mockResolvedValueOnce({ id: "n1", text: "ligar ao fornecedor", priority: "urgente", done: false, createdAt: new Date().toISOString() });
    render(<DashboardPage />);
    const campo = (await screen.findByLabelText("Novo aviso")) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "ligar ao fornecedor" } });
    fireEvent.change(screen.getByLabelText("Prioridade"), { target: { value: "urgente" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Aviso" }));
    expect(notesApi.create).toHaveBeenCalledWith("ligar ao fornecedor", "urgente");
  });

  it("no celular os KPIs entram em grade 2x2 com cartões compactos e nunca um abaixo do outro", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // a grade de 420 px era 1 coluna (cartões empilhados); passa a 2 colunas com vão curto
    expect(css).toMatch(
      /@media \(max-width: 420px\) \{\s*\.shell\.creche \.stats \{\s*grid-template-columns: repeat\(2, 1fr\);\s*gap: 10px;/,
    );
    // cartão compacto: só valor e rótulo (a dica some e o número encolhe)
    expect(css).toMatch(/\.shell\.creche \.stats \.stat-hint \{\s*display: none;\s*\}/);
    expect(css).toMatch(/\.shell\.creche \.stats \.stat-value \{\s*font-size: 26px;/);
    expect(css).toMatch(/\.shell\.creche \.stat\.lead \.stat-value \{\s*font-size: 30px;/);
    // a base em telas maiores continua a grade de sempre
    expect(css).toMatch(/\.shell\.creche \.stats \{\s*grid-template-columns: 1\.4fr 1fr;\s*\}/);
  });

  it("o formulário de aviso nasce em grade: o campo na linha toda e a linha de prioridade e botão", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.add-note \{\s*display: grid;\s*gap: 8px;\s*margin-bottom: 12px;/);
    expect(css).toMatch(/\.add-note-row \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(css).toMatch(/\.add-note-priority span \{[^}]*font-weight: 700;/);
  });

  it("a saudação do painel fica em uma linha e o 'Ver mais' garante 44 px de altura", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.dash \.page-head h2,\s*\.dash \.hello h2 \{\s*white-space: nowrap;\s*\}/);
    // PET-71: o "Ver mais" mora no rodapé do cartão de avisos, como botão de 44 px
    expect(css).toMatch(/\.dash \.card-foot \.btn \{\s*min-height: 44px;/);
  });
});
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "Patas & Cia", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/api", () => ({ productsApi: api }));

import { ProductsBoard } from "@/components/app/ProductsBoard";
import { BarChart } from "@/components/BarChart";
import { reservasNoPeriodo } from "@/components/creche/Calendario";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const lerSrc = (arquivo: string) => readFileSync(join(process.cwd(), "src", arquivo), "utf8");
const base = {
  cost: 0, durationMinutes: null, onlineBooking: false, performerRole: null, billingType: null, serviceLine: null,
  packageDays: null, validityDays: null, daysPerWeek: null, occupiesSlot: false, active: true,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-132 · revisão: Produtos", () => {
  it("cadastrar com nome vazio mostra a mensagem junto do campo e não chama a API", async () => {
    api.list.mockResolvedValue([]);
    render(<ProductsBoard />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Novo produto" }))[0]!);
    fireEvent.change(screen.getByLabelText("Preço (R$)"), { target: { value: "10,00" } });
    fireEvent.change(screen.getByLabelText("Custo (R$)"), { target: { value: "5,00" } });
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "   " } });
    fireEvent.submit(document.getElementById("product-form")!);
    expect((await screen.findByRole("alert")).textContent).toBe("Preencha o nome do produto.");
    expect(api.create).not.toHaveBeenCalled();
  });

  it("editar com o nome apagado também recusa e não chama a API", async () => {
    api.list.mockResolvedValue([{ ...base, id: "1", name: "Escova Rasqueadeira", category: "acessorios", price: 3990, stock: 3, minStock: 1 }]);
    render(<ProductsBoard />);
    fireEvent.click(await screen.findByRole("button", { name: /Editar Escova/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "" } });
    fireEvent.submit(document.getElementById("product-form")!);
    expect((await screen.findByRole("alert")).textContent).toBe("Preencha o nome do produto.");
    expect(api.update).not.toHaveBeenCalled();
  });
});

describe("PET-132 · revisão: demais itens", () => {
  it("gráfico de 90 dias: rótulos do eixo com dia/mês, em poucos pontos de parada", () => {
    const points = Array.from({ length: 90 }, (_, i) => ({
      day: new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
      revenue: 100,
      sales: 1,
    }));
    const { container } = render(<BarChart points={points as never} />);
    const visiveis = [...container.querySelectorAll<HTMLElement>(".axis span")].filter((s) => s.style.visibility === "visible");
    expect(visiveis.length).toBeLessThanOrEqual(7);
    expect(visiveis[0]!.textContent).toMatch(/^\d{2}\/\d{2}$/);
    expect(lerSrc("styles/components.css")).toMatch(/\.chart \.axis span \{\s*flex: 1;\s*min-width: 0;/);
  });

  it("Calendário: soma as reservas de creche do período antes de fechar", () => {
    const occ = new Map(
      ["2027-01-10", "2027-01-11", "2027-01-12"].map((day, i) => [day, { day, daycare: { used: i + 1, limit: 10 } }] as const),
    );
    expect(reservasNoPeriodo(occ as never, "2027-01-10", "2027-01-10")).toBe(1);
    expect(reservasNoPeriodo(occ as never, "2027-01-10", "2027-01-11")).toBe(3);
    expect(reservasNoPeriodo(occ as never, "2027-02-01", "2027-02-01")).toBe(0);
    expect(lerSrc("components/creche/Calendario.tsx")).not.toContain("Fechar mesmo assim");
    expect(lerSrc("components/creche/Calendario.tsx")).toContain("FecharDia");
    expect(lerSrc("components/creche/FecharDia.tsx")).toContain("Avisar tutores");
    expect(lerSrc("components/creche/FecharDia.tsx")).toContain("Liberar vagas");
  });

  it("Pacote existente: a validade só é exigida na criação (pacote sem prazo edita e pausa)", () => {
    expect(lerSrc("components/creche/Servicos.tsx")).toContain('draft.billing === "pacote" && !draft.id && !validDays');
  });

  it("Caixa: o contador de quantidade fica fora do cartão sem ser cortado; Quadro/Planta cabe no celular", () => {
    const design = lerSrc("styles/design.css");
    const bloco = design.slice(design.indexOf("PET-132: cartão de produto no caixa"));
    expect(bloco.slice(0, bloco.indexOf(".tile .cat"))).not.toContain("overflow: hidden");
    expect(lerSrc("styles/planta.css")).toContain('"visao visao visao"');
  });

  it("revisão de experiência: filtros curtos, busca curta, Equipe, Mensagens e Produtos", () => {
    const pets = lerSrc("components/creche/PetsTutores.tsx");
    expect(pets).toContain('["vacina_vencida", "Vencidas"]');
    expect(pets).toContain('["vacina_30", "Vencem em 30 d."]');
    expect(lerSrc("components/creche/Hoje.tsx")).toContain('placeholder="Buscar pet ou tutor"');
    const equipe = lerSrc("app/app/equipe/page.tsx");
    expect(equipe.match(/ranking de/g)?.length).toBe(1);
    expect(equipe).toContain("Convidar para o sistema");
    expect(equipe).toContain("title={e.name}");
    const sup = lerSrc("components/app/SupportBoard.tsx");
    expect(sup.indexOf("support-item-head")).toBeLessThan(sup.indexOf("support-item-preview"));
    expect(sup.slice(sup.indexOf("support-item-head"), sup.indexOf("support-item-preview"))).toContain("badge danger");
    const prod = lerSrc("components/app/ProductsBoard.tsx");
    expect(prod).toContain('btn ghost sm prod-repor${baixo ? "" : " discreto"}');
    expect(prod).toContain("/> Repor estoque</button>");
  });

  it("Produtos: toda ação de repor tem rótulo e a mesma largura mínima nas duas seções", async () => {
    api.list.mockResolvedValue([
      { ...base, id: "1", name: "Escova", category: "acessorios", price: 3990, stock: 1, minStock: 5 },
      { ...base, id: "2", name: "Antipulgas", category: "farmacia", price: 8990, stock: 22, minStock: 5 },
    ]);
    render(<ProductsBoard />);
    await screen.findByText("Antipulgas");
    expect(screen.getAllByText(/Repor estoque/).length).toBe(2);
    expect(screen.getByRole("button", { name: "Ajustar estoque de Antipulgas" }).textContent?.trim()).toBe("Repor estoque");
    expect(lerSrc("styles/design.css")).toMatch(/\.products \.prod-row > \.prod-repor \{\s*min-width: 140px;/);
  });

  it("Vacinas: as regras vêm depois da lista", () => {
    const src = lerSrc("components/creche/PetsTutores.tsx");
    expect(src.indexOf("{extra}")).toBeGreaterThan(src.indexOf("cr-pager"));
  });
});

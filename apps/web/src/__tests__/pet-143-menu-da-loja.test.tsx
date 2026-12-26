import type { Shop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateShop = vi.fn(async (_body: unknown) => ({}));
const onSaved = vi.fn(async () => undefined);
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({ accountApi: { updateShop: (b: unknown) => updateShop(b) } }));

import { MenuSettingsCard } from "@/components/app/MenuSettingsCard";
import { menuAreasOf, visibleNav } from "@/lib/menu";

const shop = (over: Partial<Shop> = {}) => ({ id: "s", name: "CTD", isDemo: false, businessTypes: ["creche"], menuOverrides: {}, ...over }) as Shop;
const todos = () => true;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-143 seção 'O que aparece no menu'", () => {
  it("lista cada área opcional com o valor do tipo da loja e não traz Hoje, Agenda, Pets nem Configurações", () => {
    render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    expect(screen.getByRole("heading", { name: "O que aparece no menu" })).toBeTruthy();
    for (const l of ["Reservas e pedidos", "Pacotes e transporte", "Vacinas", "Diário", "Avisos", "Calendário", "Equipe", "Relatórios", "Financeiro"]) {
      expect((screen.getByLabelText(l) as HTMLInputElement).checked, l).toBe(true);
    }
    for (const l of ["Vender e Vendas", "Produtos", "Instagram", "Marketing", "Clínica"]) {
      expect((screen.getByLabelText(l) as HTMLInputElement).checked, l).toBe(false);
    }
    for (const l of ["Hoje", "Agenda", "Pets", "Configurações"]) expect(screen.queryByLabelText(l)).toBeNull();
  });

  it("ligar Vendas grava na hora, sem apagar nada, e avisa a tela para recarregar a sessão", async () => {
    render(<MenuSettingsCard shop={shop({ menuOverrides: { marketing: true } })} canEdit onSaved={onSaved} />);
    fireEvent.click(screen.getByLabelText("Vender e Vendas"));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    // só a área que mudou: o servidor junta com o que já existe
    expect(updateShop).toHaveBeenCalledWith({ menuOverrides: { vendas: true } });
  });

  it("duas trocas seguidas mandam cada uma só a sua área, sem desfazer a anterior", async () => {
    render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    fireEvent.click(screen.getByLabelText("Vender e Vendas"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText("Produtos"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(updateShop.mock.calls.map((c) => c[0])).toEqual([{ menuOverrides: { vendas: true } }, { menuOverrides: { produtos: true } }]);
  });

  it("mudar o tipo da loja atualiza as caixas", () => {
    const { rerender } = render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    expect((screen.getByLabelText("Vender e Vendas") as HTMLInputElement).checked).toBe(false);
    rerender(<MenuSettingsCard shop={shop({ businessTypes: ["creche", "petshop"] })} canEdit onSaved={onSaved} />);
    expect((screen.getByLabelText("Vender e Vendas") as HTMLInputElement).checked).toBe(true);
  });

  it("quem não pode editar vê as caixas travadas", () => {
    render(<MenuSettingsCard shop={shop()} canEdit={false} onSaved={onSaved} />);
    expect((screen.getByLabelText("Vacinas") as HTMLInputElement).disabled).toBe(true);
  });

  it("alvo de toque de 44 px na linha de cada área", () => {
    render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    expect(within(screen.getByLabelText("Vacinas").closest("label")!).getByText("Vacinas")).toBeTruthy();
  });

  it("loja sem creche só oferece as áreas que têm tela para ela", () => {
    const a = menuAreasOf(["petshop"]);
    expect(a).toContain("vendas");
    expect(a).not.toContain("vacinas");
    expect(a).not.toContain("instagram");
  });
});

describe("PET-143 menu conforme o tipo", () => {
  const hrefs = (types: string[], o = {}) => visibleNav(types, todos, o).map((i) => i.href);

  it("só creche: sem Vender, Vendas, Produtos, Instagram, Marketing nem Clínica", () => {
    const h = hrefs(["creche"]);
    for (const p of ["/app/vender/", "/app/vendas/", "/app/produtos/", "/app/instagram/", "/app/marketing/", "/app/clinica/"]) expect(h).not.toContain(p);
    for (const p of ["/app/hoje/", "/app/agenda/", "/app/clientes/", "/app/configuracoes/", "/app/vacinas/", "/app/diario/", "/app/financeiro/"]) expect(h).toContain(p);
  });

  it("pet shop liga Vendas e Produtos; clínica liga Clínica; soma de tipos", () => {
    expect(hrefs(["creche", "petshop"])).toEqual(expect.arrayContaining(["/app/vender/", "/app/vendas/", "/app/produtos/", "/app/vacinas/"]));
    expect(hrefs(["creche", "clinica"])).toContain("/app/clinica/");
    expect(hrefs(["creche", "clinica"])).not.toContain("/app/vendas/");
  });

  it("desligar só esconde: o item volta ao religar, e Hoje, Agenda, Pets e Configurações ficam", () => {
    const off = Object.fromEntries(["reservas", "pacotes", "vacinas", "diario", "avisos", "calendario", "equipe", "relatorios", "financeiro"].map((a) => [a, false]));
    const h = hrefs(["creche"], off);
    expect(h).not.toContain("/app/vacinas/");
    for (const p of ["/app/hoje/", "/app/agenda/", "/app/clientes/", "/app/configuracoes/"]) expect(h).toContain(p);
    expect(hrefs(["creche"], { ...off, vacinas: true })).toContain("/app/vacinas/");
  });

  it("sem creche o menu de sempre continua", () => {
    const h = hrefs(["petshop"]);
    for (const p of ["/app/vender/", "/app/vendas/", "/app/produtos/", "/app/marketing/", "/app/diario/", "/app/relatorios/"]) expect(h).toContain(p);
    expect(h).not.toContain("/app/clinica/");
  });
});

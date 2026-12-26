import type { Shop } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
// o nome da linha pode vir com a etiqueta "recomendado" depois
const caixa = (nome: string) => screen.getByLabelText(new RegExp(`^${nome}`));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-143 seção 'O que aparece no menu'", () => {
  it("lista cada área opcional com o valor do tipo da loja e não traz Hoje, Agenda, Pets nem Configurações", () => {
    render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    expect(screen.getByRole("heading", { name: "O que aparece no menu" })).toBeTruthy();
    for (const l of ["Reservas e pedidos", "Pacotes e transporte", "Vacinas", "Diário", "Avisos", "Calendário", "Equipe", "Relatórios", "Financeiro"]) {
      expect((caixa(l) as HTMLInputElement).checked, l).toBe(true);
    }
    for (const l of ["Vender e Vendas", "Produtos", "Instagram", "Marketing", "Clínica"]) {
      expect((caixa(l) as HTMLInputElement).checked, l).toBe(false);
    }
    for (const l of ["Hoje", "Agenda", "Pets", "Configurações"]) expect(screen.queryByLabelText(new RegExp(`^${l}`))).toBeNull();
  });

  it("ligar Vendas grava na hora, sem apagar nada, e avisa a tela para recarregar a sessão", async () => {
    render(<MenuSettingsCard shop={shop({ menuOverrides: { marketing: true } })} canEdit onSaved={onSaved} />);
    fireEvent.click(caixa("Vender e Vendas"));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    // só a área que mudou: o servidor junta com o que já existe
    expect(updateShop).toHaveBeenCalledWith({ menuOverrides: { vendas: true } });
  });

  it("duas trocas seguidas mandam cada uma só a sua área, sem desfazer a anterior", async () => {
    render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    fireEvent.click(caixa("Vender e Vendas"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    fireEvent.click(caixa("Produtos"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(updateShop.mock.calls.map((c) => c[0])).toEqual([{ menuOverrides: { vendas: true } }, { menuOverrides: { produtos: true } }]);
  });

  it("mudar o tipo da loja atualiza as caixas", () => {
    const { rerender } = render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    expect((caixa("Vender e Vendas") as HTMLInputElement).checked).toBe(false);
    rerender(<MenuSettingsCard shop={shop({ businessTypes: ["creche", "petshop"] })} canEdit onSaved={onSaved} />);
    expect((caixa("Vender e Vendas") as HTMLInputElement).checked).toBe(true);
  });

  it("quem não pode editar vê as caixas travadas", () => {
    render(<MenuSettingsCard shop={shop()} canEdit={false} onSaved={onSaved} />);
    expect((caixa("Vacinas") as HTMLInputElement).disabled).toBe(true);
  });

  it("cada área é uma linha inteira clicável, com o interruptor à direita e 'recomendado' no que o tipo liga", () => {
    render(<MenuSettingsCard shop={shop()} canEdit onSaved={onSaved} />);
    const linha = caixa("Vacinas").closest("label")!;
    expect(linha.className).toContain("menu-linha");
    expect(within(linha).getByText("recomendado")).toBeTruthy();
    expect(within(caixa("Marketing").closest("label")!).queryByText("recomendado")).toBeNull();
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.menu-linha \{[^}]*min-height: 48px;/);
    expect(css).toMatch(/\.menu-linha input \{[^}]*order: 3;/);
  });

  it("tipo de negócio ligado tem check e cor da marca; desligado, contorno neutro", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.settings \.tipo-chip\[aria-pressed="true"\] \{[^}]*background: var\(--brand\)/);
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

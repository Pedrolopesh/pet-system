import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "Patas & Cia", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
const api = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/api", () => ({ productsApi: api }));

import { ProductsBoard } from "@/components/app/ProductsBoard";

const base = {
  cost: 0, durationMinutes: null, onlineBooking: false, performerRole: null, billingType: null, serviceLine: null,
  packageDays: null, validityDays: null, daysPerWeek: null, occupiesSlot: false, active: true,
};
const prod = (id: string, name: string, category: string, price: number, stock: number | null, minStock = 0) =>
  ({ ...base, id, name, category, price, stock, minStock }) as never;

beforeEach(() => {
  api.list.mockResolvedValue([
    prod("1", "Escova rasqueadeira", "acessorios", 3990, 3, 5),
    prod("2", "Tapete higiênico 30 un.", "higiene", 6490, 0, 10),
    prod("3", "Antipulgas 10 a 25 kg", "farmacia", 8990, 22, 5),
    prod("4", "Bifinho de carne 65 g", "petiscos", 1290, 120, 20),
  ]);
});
afterEach(() => {
  cleanup();
  api.list.mockReset();
});

describe("PET-121 · Produtos no celular (desenho 03)", () => {
  it("título com a contagem, Vender, busca, filtros e o botão Novo produto", async () => {
    render(<ProductsBoard />);
    expect(await screen.findByRole("heading", { name: "Produtos" })).toBeTruthy();
    expect(screen.getByText("4 itens, 2 acabando")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Vender/ }).getAttribute("href")).toMatch(/^\/app\/vender\/?$/);
    expect(screen.getByRole("searchbox", { name: "Buscar produto" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tudo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mais filtros" })).toBeTruthy();
    // Um no cabeçalho (computador) e um fixo embaixo (celular); o CSS mostra só um.
    expect(screen.getAllByRole("button", { name: "Novo produto" }).length).toBe(2);
  });

  it("PET-161: o rótulo do Repor é o mesmo nas duas seções", async () => {
    render(<ProductsBoard />);
    await screen.findByText("Escova rasqueadeira");
    const rotulos = screen.getAllByRole("button", { name: /^Ajustar estoque de/ }).map((b) => b.textContent?.trim());
    expect(new Set(rotulos)).toEqual(new Set(["Repor estoque"]));
  });

  it("separa Acabando (com o mínimo do cadastro) de Em estoque, e o preço vem em etiqueta", async () => {
    render(<ProductsBoard />);
    await screen.findByText("Escova rasqueadeira");
    const acabando = screen.getByRole("heading", { name: "Acabando" }).nextElementSibling as HTMLElement;
    expect(within(acabando).getByText("3 un., peça mais 5")).toBeTruthy();
    expect(within(acabando).getByText("Acabou, peça 10")).toBeTruthy();
    const estoque = screen.getByRole("heading", { name: "Em estoque" }).nextElementSibling as HTMLElement;
    expect(within(estoque).getByText("Antipulgas 10 a 25 kg")).toBeTruthy();
    expect(estoque.querySelectorAll(".price-tag").length).toBe(2);
    expect(estoque.textContent).toMatch(/R\$\s89,90/);
  });

  it("sem item acabando, o grupo Acabando não aparece", async () => {
    api.list.mockResolvedValue([prod("3", "Antipulgas", "farmacia", 8990, 22, 5)]);
    render(<ProductsBoard />);
    await screen.findByText("Antipulgas");
    expect(screen.queryByRole("heading", { name: "Acabando" })).toBeNull();
    expect(screen.getByText("1 item, 0 acabando")).toBeTruthy();
  });

  it("o filtro abre Estoque baixo e Mostrar desativados; Estoque baixo deixa só os que acabam", async () => {
    render(<ProductsBoard />);
    await screen.findByText("Escova rasqueadeira");
    expect(screen.queryByRole("button", { name: /Estoque baixo/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mais filtros" }));
    fireEvent.click(screen.getByRole("button", { name: /Estoque baixo/ }));
    expect(screen.queryByText("Antipulgas 10 a 25 kg")).toBeNull();
    expect(screen.getByText("Escova rasqueadeira")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mostrar desativados" })).toBeTruthy();
  });

  it("a margem de cada item aparece na linha (escondida só no celular) e o desativado não perde contraste", async () => {
    render(<ProductsBoard />);
    await screen.findByText("Escova rasqueadeira");
    // preço 39,90, custo 0 → 100%
    expect(screen.getAllByText("margem 100%").length).toBe(4);
    const css = readFileSync("src/styles/design.css", "utf8");
    expect(css).toMatch(/\.products \.prod-margem \{\s*display: none/);
    expect(css).toMatch(/@media \(min-width: 961px\) \{\s*\.products \.prod-margem \{\s*display: inline/);
    expect(css).not.toMatch(/\.prod-row\.off \{[^}]*opacity/);
  });

  it("links, filtros e seletores da creche têm 44 px de altura mínima", () => {
    const css = readFileSync("src/styles/design.css", "utf8");
    for (const cls of [".cr-link", ".cr-chip", ".cr-set", ".rules-link", ".tq-kind button"]) {
      const re = new RegExp(`\\.shell \\.content ${cls.replace(".", "\\.")}[,\\s{][^{]*\\{[^}]*min-height: 44px`);
      expect(css, cls).toMatch(re);
    }
  });

  it("sem faixa tracejada, grupos com o mesmo estilo, lista na largura toda e etiqueta de preço fechada", async () => {
    const { container } = render(<ProductsBoard />);
    await screen.findByText("Escova rasqueadeira");
    expect(container.querySelector(".guide-rail")).toBeNull();
    expect(container.querySelectorAll("h3.prod-grupo.warn").length).toBe(1);
    expect(screen.getByRole("heading", { name: "Acabando" }).className).toContain("warn");
    const css = readFileSync("src/styles/design.css", "utf8");
    expect(css).not.toMatch(/\.products \.prod-list \{\s*max-width/);
    expect(css).toMatch(/\.products \.price-tag \{\s*padding-left: 12px;\s*clip-path: none/);
    expect(css).toMatch(/\.products \.price-tag \.price-tag-hole \{\s*display: none/);
    expect(css).toMatch(/\.topbar-user \{\s*margin-left: auto/);
    expect(css).toMatch(/\.shell \.topbar \.demo \{\s*display: inline-flex/);
  });

  it("alvos de 44 px, preço numa linha só e botão fixo acima da barra de baixo no CSS", () => {
    const css = readFileSync("src/styles/design.css", "utf8");
    expect(css).toMatch(/\.products \.prod-nome \{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.products \.prod-filtro \{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.products \.price-tag \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.products \.prod-novo \{\s*position: sticky/);
  });

  it("PET-161: Novo produto fica à mão no computador e o Repor não aperta o nome no celular", () => {
    const css = readFileSync("src/styles/design.css", "utf8");
    const creche = readFileSync("src/styles/creche.css", "utf8");
    // A regra que vence é `.shell .products .prod-novo` (3 classes): no computador ela some, e o botão vai para o cabeçalho.
    expect(creche).toMatch(/@media \(min-width: 961px\) \{[^}]*\.shell \.products \.prod-novo \{ display: none; \}/);
    expect(css).toMatch(/\.products \.prod-novo-top \{\s*display: none/);
    expect(css).toMatch(/@media \(min-width: 961px\) \{\s*\.products \.prod-novo-top \{\s*display: inline-flex/);
    // Abaixo de 961 px nenhuma linha mostra o Repor; no computador a largura é a mesma nas duas seções.
    expect(css).toMatch(/@media \(max-width: 960px\) \{\s*\.products \.prod-row > \.prod-repor \{\s*display: none/);
    expect(css).toMatch(/\.products \.prod-row > \.prod-repor \{\s*width: 150px/);
    expect(css).toMatch(/\.products \.prod-grupo\.warn \{\s*color: #8a4f00/);
  });

  it("PET-161: item em estoque pede Repor pela ficha de edição", async () => {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    render(<ProductsBoard />);
    await screen.findByText("Antipulgas 10 a 25 kg");
    fireEvent.click(screen.getByRole("button", { name: "Editar Antipulgas 10 a 25 kg" }));
    expect(screen.getAllByRole("button", { name: /Repor estoque/ }).length).toBeGreaterThan(0);
  });
});

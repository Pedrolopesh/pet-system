import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }) }));
const api = vi.hoisted(() => ({
  products: vi.fn(), clients: vi.fn(), employees: vi.fn(), agenda: vi.fn(), create: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  productsApi: { list: api.products },
  clientsApi: { list: api.clients },
  employeesApi: { list: api.employees },
  agendaApi: { list: api.agenda, get: vi.fn() },
  salesApi: { create: api.create },
}));

import { PosBoard } from "@/components/app/PosBoard";

const base = {
  cost: 0, durationMinutes: null, onlineBooking: false, performerRole: null, billingType: null, serviceLine: null,
  packageDays: null, validityDays: null, daysPerWeek: null, occupiesSlot: false, active: true,
};
const prod = (id: string, name: string, category: string, price: number, stock: number | null, minStock = 0) =>
  ({ ...base, id, name, category, price, stock, minStock }) as never;

beforeEach(() => {
  api.products.mockResolvedValue([
    prod("1", "Antipulgas 10 a 25 kg", "farmacia", 8990, 22, 5),
    prod("2", "Escova rasqueadeira", "acessorios", 3990, 3, 5),
    prod("3", "Banho porte pequeno", "servico", 5500, null),
  ]);
  api.clients.mockResolvedValue([]);
  api.employees.mockResolvedValue([{ id: "e1", name: "Diego Ramos", role: "atendente", active: true }]);
  api.agenda.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const css = (n: string) => readFileSync(join(process.cwd(), "src/styles", n), "utf8");

describe("PET-160 · Vender (ESTILO-A2 07)", () => {
  it("título, busca, Nova venda e o cabeçalho das duas colunas", async () => {
    render(<PosBoard />);
    expect(await screen.findByRole("heading", { name: "Vender" })).toBeTruthy();
    expect(screen.getByText("Produtos e serviços do balcão.")).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Buscar produto" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Nova venda/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Produtos" })).toBeTruthy();
    expect(screen.getByText("3 itens, 1 acabando. Toque em Adicionar.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Carrinho" })).toBeTruthy();
  });

  it("cada produto é uma linha com Adicionar, categoria e estoque, aviso de acabando e preço", async () => {
    render(<PosBoard />);
    await screen.findByText("Antipulgas 10 a 25 kg");
    const linhas = document.querySelectorAll(".prod-lista .prod-linha");
    expect(linhas.length).toBe(3);
    const antipulgas = within(linhas[0] as HTMLElement);
    expect(antipulgas.getByText(/Farmácia, 22 un\./)).toBeTruthy();
    expect(antipulgas.getByRole("button", { name: "Adicionar Antipulgas 10 a 25 kg" }).textContent).toBe("Adicionar");
    expect(linhas[0]!.textContent).toMatch(/R\$\s89,90/);
    expect(within(linhas[1] as HTMLElement).getByText("3 un., acabando")).toBeTruthy();
  });

  it("Adicionar põe no carrinho ao lado, com total e Fechar venda", async () => {
    render(<PosBoard />);
    await screen.findByText("Antipulgas 10 a 25 kg");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Antipulgas 10 a 25 kg" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Banho porte pequeno" }));
    const carrinho = screen.getByLabelText("Carrinho");
    expect(within(carrinho).getByText("Cliente avulso", { selector: "strong" })).toBeTruthy();
    expect(within(carrinho).getByText("Atendente: Diego Ramos")).toBeTruthy();
    expect(within(carrinho).getAllByRole("listitem").length).toBe(2);
    for (const f of ["Pix", "Crédito", "Débito", "Dinheiro"]) expect(within(carrinho).getByRole("button", { name: f })).toBeTruthy();
    expect(within(carrinho).getByText("Subtotal")).toBeTruthy();
    expect(within(carrinho).getByRole("button", { name: /Fechar venda · R\$\s144,90/ })).toBeTruthy();
  });

  it("Nova venda esvazia o carrinho", async () => {
    render(<PosBoard />);
    await screen.findByText("Escova rasqueadeira");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Escova rasqueadeira" }));
    expect(screen.getByRole("button", { name: /Fechar venda · R\$\s39,90/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Nova venda/ }));
    await waitFor(() => expect(screen.getByText("Carrinho vazio")).toBeTruthy());
  });

  it("no computador o carrinho fica à direita; no celular a linha vira cartão de uma coluna", () => {
    const v = css("vender.css");
    expect(v).toMatch(/@media \(min-width: 1081px\) \{\s*\.pos:has\(> \.catalog\) \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(360px, 1\.45fr\);/);
    expect(v).toMatch(/@media \(max-width: 1080px\) \{\s*\.pos \.prod-linha \{\s*grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(v).toMatch(/\.pos \.prod-add \{[^}]*min-height: 44px;/);
    expect(v).toMatch(/\.pos \.prod-info small \{ font-size: 15px;/);
    expect(v).toMatch(/\.pos \.pay button\[aria-pressed="true"\] \{ background: var\(--barra\); color: var\(--on-barra\)/);
  });

  it("o corte das duas colunas é o mesmo da gaveta do carrinho do app.css", () => {
    const gaveta = css("app.css").match(/@media \(max-width: (\d+)px\) \{\s*& \{\s*grid-template-columns: 1fr;[^}]*\}\s*\.cart \{\s*position: fixed;/);
    expect(gaveta).toBeTruthy();
    const corte = Number(gaveta![1]);
    const v = css("vender.css");
    expect(v).toContain(`@media (min-width: ${corte + 1}px) {`);
    expect(v).toContain(`@media (max-width: ${corte}px) {`);
  });

  it("o vender.css só carrega na rota de Vender e todo seletor dele é do .pos", () => {
    expect(readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8")).not.toContain("vender.css");
    expect(readFileSync(join(process.cwd(), "src/app/app/vender/page.tsx"), "utf8")).toContain('import "@/styles/vender.css"');
    const semComentario = css("vender.css").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of semComentario.matchAll(/^\s*(\.[^{}@]+)\{/gm)) expect(m[1]!.trim(), m[1]).toMatch(/^\.pos\b/);
  });
});

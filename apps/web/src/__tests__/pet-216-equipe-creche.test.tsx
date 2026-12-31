import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sessao = vi.hoisted(() => ({ tipos: ["creche"] as string[] }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "Patas", isDemo: false, businessTypes: sessao.tipos } },
    can: () => true,
  }),
}));
const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/api", () => ({ employeesApi: api, driversApi: { list: vi.fn(async () => []) } }));

import TeamPage from "@/app/app/equipe/page";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const NOME = "Teste QA Profissional com Nome Bem Comprido";
const prof = { id: "1", name: NOME, role: "atendente", active: true, salesThisMonth: 3, revenueThisMonth: 120 };
const proibido = /venda|receita|caixa/i;

beforeEach(() => {
  sessao.tipos = ["creche"];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-216 · Equipe na creche", () => {
  it("estado vazio da creche fala em atendimentos e diárias", async () => {
    api.list.mockResolvedValue([]);
    const { container } = render(<TeamPage />);
    await screen.findByText("Cadastre quem atende para registrar atendimentos e diárias e montar a agenda");
    expect(container.textContent ?? "").not.toMatch(proibido);
  });

  it("creche com profissional: tela, coroa e modal sem vendas, receita ou caixa", async () => {
    api.list.mockResolvedValue([prof]);
    const { container } = render(<TeamPage />);
    await screen.findByText(NOME);
    expect(container.querySelector(".crown")?.getAttribute("title")).toBe("Mais atendimentos no mês");
    // PET-212: o troféu é a etiqueta "1º" ao lado da função, nunca sobre o avatar nem dentro do nome.
    expect(container.querySelector(".member-tags .crown")?.textContent).toContain("1º");
    expect(container.querySelector(".member-avatar .crown")).toBeNull();
    expect(container.querySelector(".member-nome .crown")).toBeNull();
    expect(screen.getByText("Faturado")).toBeTruthy();
    expect(container.querySelector(".member-nome")?.getAttribute("title")).toBe(NOME);
    fireEvent.click(screen.getByLabelText(`Editar ${NOME}`));
    await screen.findByText("Ativo (aparece na agenda e nos atendimentos)", { exact: false });
    expect(container.textContent ?? "").not.toMatch(proibido);
    expect(document.body.textContent ?? "").not.toMatch(proibido);
  });

  it("pet shop mantém Vendas, Receita e os textos de hoje", async () => {
    sessao.tipos = ["petshop"];
    api.list.mockResolvedValue([prof]);
    render(<TeamPage />);
    await screen.findByText("Vendas");
    expect(screen.getByText("Receita")).toBeTruthy();
    expect(document.querySelector(".crown")?.getAttribute("title")).toBe("Mais vendas no mês");
    fireEvent.click(screen.getByLabelText(`Editar ${NOME}`));
    await waitFor(() => expect(screen.getByText("Ativo (aparece no caixa e na agenda)", { exact: false })).toBeTruthy());
  });

  it("pet shop sem profissionais mantém o estado vazio de vendas", async () => {
    sessao.tipos = ["petshop"];
    api.list.mockResolvedValue([]);
    render(<TeamPage />);
    await screen.findByText("Cadastre quem atende para registrar vendas e montar a agenda.");
  });

  it("CSS: nome em até 2 linhas, sem reticências, em qualquer largura", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    const bloco = css.slice(css.indexOf(".equipe .member-nome {"));
    const regra = bloco.slice(0, bloco.indexOf("}"));
    expect(regra).not.toContain("line-clamp");
    expect(regra).toContain("overflow: visible");
    expect(regra).toContain("white-space: normal");
    expect(regra).toContain("text-overflow: clip");
    expect(regra).toContain("overflow-wrap: anywhere");
    expect(regra).toContain("min-width: 0");
    expect(css).toContain(".equipe .member .nums {\n  margin-top: auto;");
    expect(css).toContain("align-self: flex-start;");
    expect(css).toContain(".equipe .member .member-tags .crown {\n  position: static;");
    expect(css).toContain(".equipe .member .head > div {\n  grid-template-columns: minmax(0, 1fr);");
  });
});

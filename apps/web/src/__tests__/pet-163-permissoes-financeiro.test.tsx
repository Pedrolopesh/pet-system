import { FINANCIAL_LINES, LABELS, PERMISSIONS, USER_ROLES, can as roleCan } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sessao = vi.hoisted(() => ({ role: "atendente" as string }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Diego", role: sessao.role }, shop: { name: "CTD - Centro de Treinamento Canino", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));
const api = vi.hoisted(() => ({ financial: vi.fn() }));
vi.mock("@/lib/api", () => ({ reportsApi: { financial: api.financial } }));
const csv = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock("@/lib/csv", async (orig) => ({ ...(await orig<typeof import("@/lib/csv")>()), download: csv.download }));

import { FinanceiroPorServico } from "@/components/app/FinanceiroPorServico";
import { PERMISSION_TEXTS, PermissoesPorPapel } from "@/components/app/PermissoesPorPapel";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");
const data = (period: string, extra = {}) => ({
  period,
  revenue: 1234500,
  cost: 20000,
  grossProfit: 1214500,
  lines: [
    { line: "creche", revenue: 800000 },
    { line: "hospedagem", revenue: 400000 },
    { line: "transporte", revenue: 34500 },
  ],
  byDay: [{ day: "2026-12-01", revenue: 100, sales: 1 }],
  ...extra,
});

beforeEach(() => {
  sessao.role = "atendente";
  api.financial.mockImplementation(async (p: string) => data(p));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-163 · Permissões", () => {
  it("cada papel mostra Pode / Não pode exatamente como as regras do contrato", () => {
    render(<PermissoesPorPapel />);
    for (const role of USER_ROLES) {
      const card = screen.getByRole("region", { name: LABELS.userRole[role] });
      for (const a of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]) {
        const li = Array.from(card.querySelectorAll("li")).find((l) => l.textContent?.includes(PERMISSION_TEXTS[a].title))!;
        expect(li, `${role}/${a}`).toBeTruthy();
        expect(li.className).toBe(roleCan(role, a) ? "sim" : "nao");
        expect(li.querySelector(".perm-estado")?.textContent).toBe(roleCan(role, a) ? "Pode" : "Não pode");
      }
    }
  });

  it("toda ação das regras tem título e texto em português", () => {
    for (const a of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]) {
      expect(PERMISSION_TEXTS[a]?.title, a).toBeTruthy();
      expect(PERMISSION_TEXTS[a]?.text, a).toBeTruthy();
    }
  });

  it("só o papel de quem está logado leva a etiqueta Você, para cada papel", () => {
    for (const role of USER_ROLES) {
      sessao.role = role;
      const { unmount } = render(<PermissoesPorPapel />);
      for (const r of USER_ROLES) {
        const has = screen.getByRole("region", { name: LABELS.userRole[r] }).textContent?.includes("Você");
        expect(has, `${role} vê ${r}`).toBe(r === role);
      }
      unmount();
    }
  });

  it("é só consulta: sem botão nem campo que mude papel, e leva à equipe", () => {
    render(<PermissoesPorPapel />);
    expect(document.querySelectorAll("button, input, select")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Ver a equipe" }).getAttribute("href")).toBe("/app/equipe/");
  });

  it("cabe de 320 a 430 px: grade flexível, texto de apoio com 15 px que quebra, sem largura fixa", () => {
    const c = css("creche.css");
    expect(c).toMatch(/\.perm-grid \{[^}]*minmax\(min\(100%, 300px\), 1fr\)/);
    expect(c).toMatch(/\.perm-lista small \{[^}]*font-size: 15px[^}]*overflow-wrap: anywhere/);
    expect(c).not.toMatch(/\.perm-(grid|card|lista)[^{]*\{[^}]*[^-]width: \d{3,}px/);
  });
});

describe("PET-163 · Financeiro por serviço", () => {
  it("mostra uma linha por serviço com o valor, e o serviço sem receita aparece zerado", async () => {
    api.financial.mockResolvedValue(data("mes", { lines: [{ line: "creche", revenue: 800000 }] }));
    render(<FinanceiroPorServico />);
    await screen.findByText("Receita por linha de serviço");
    const lista = document.querySelector(".cats") as HTMLElement;
    expect(lista.querySelectorAll("li")).toHaveLength(FINANCIAL_LINES.length);
    for (const l of FINANCIAL_LINES) expect(lista.textContent).toContain(LABELS.financialLine[l]);
    const hosp = within(lista).getByText(LABELS.financialLine.hospedagem).closest("li")!;
    expect(hosp.textContent).toMatch(/R\$\s?0,00/);
    expect(lista.textContent).toMatch(/8\.000,00/);
  });

  it("mostra receita, custo e lucro bruto, com o aviso de que não há despesas", async () => {
    render(<FinanceiroPorServico />);
    await screen.findByText("Receita por linha de serviço");
    for (const t of ["Receita", "Custo dos itens vendidos", "Lucro bruto"]) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    expect(document.body.textContent).toMatch(/12\.345,00/);
    expect(document.body.textContent).toContain("Sem despesas lançáveis nesta versão");
  });

  it("trocar o período pede à API o período escolhido e marca o botão", async () => {
    render(<FinanceiroPorServico />);
    await screen.findByText("Receita por linha de serviço");
    expect(api.financial).toHaveBeenLastCalledWith("mes");
    const grupo = screen.getByRole("group", { name: "Período" });
    expect(grupo.querySelectorAll("button")).toHaveLength(4);
    fireEvent.click(within(grupo).getByRole("button", { name: "30 dias" }));
    await waitFor(() => expect(api.financial).toHaveBeenLastCalledWith("30"));
    expect(within(grupo).getByRole("button", { name: "30 dias" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(grupo).getByRole("button", { name: "Este mês" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("erro da API aparece escrito na tela, sem quebrar", async () => {
    api.financial.mockRejectedValue(new Error("falhou"));
    render(<FinanceiroPorServico />);
    await waitFor(() => expect(document.querySelector("p.error")?.textContent).toBeTruthy());
    expect(screen.getByRole("heading", { name: "Financeiro por serviço" })).toBeTruthy();
  });

  it("exportar CSV fica desligado até carregar e depois baixa as linhas e o total", async () => {
    render(<FinanceiroPorServico />);
    const btn = screen.getByRole("button", { name: /Exportar CSV/ }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);
    expect(csv.download).toHaveBeenCalledTimes(1);
    const [nome, conteudo] = csv.download.mock.calls[0] as [string, string];
    expect(nome).toBe("financeiro-mes.csv");
    expect(conteudo).toContain("Linha;Receita (R$)");
    expect(conteudo).toContain("Total;12345,00");
    for (const l of FINANCIAL_LINES) expect(conteudo).toContain(LABELS.financialLine[l]);
  });

  it("cabe de 320 a 430 px: valor sobe para a linha do nome, texto quebra e cartões em uma coluna", () => {
    const cel = css("celular.css");
    expect(cel).toMatch(/\.cats li > span \{ min-width: 0; overflow-wrap: anywhere; \}/);
    expect(cel).toMatch(/@media \(max-width: 640px\) \{\s*\.cats li \{ grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(css("creche.css")).toMatch(/\.reports \.stats,[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(css("creche.css")).toMatch(/\.stack-page \.toolbar > \* \{ min-width: 0; max-width: 100%; \}/);
  });
});

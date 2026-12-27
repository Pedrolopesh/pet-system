import type { PetList } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Diego", role: "gerente" }, shop: { name: "Patas", isDemo: false, businessTypes: ["creche"] } },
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
const api = vi.hoisted(() => ({ pets: vi.fn(), financial: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: { pets: api.pets }, reportsApi: { financial: api.financial } }));

import { FinanceiroPorServico } from "@/components/app/FinanceiroPorServico";
import { PermissoesPorPapel } from "@/components/app/PermissoesPorPapel";
import { VacinasCreche } from "@/components/creche/VacinasCreche";
import { NAV } from "@/lib/menu";

const read = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");
const state = (vaccine: string | null, dueDay: string | null, days: number | null, s: "vencida" | "vence_em_breve" | "em_dia" | "sem_registro", label: string) => ({
  state: s,
  label,
  vaccine,
  dueDay,
  days,
});
const pet = (petId: string, name: string, vaccine: ReturnType<typeof state>) => ({
  petId,
  name,
  breed: "Spitz",
  species: "cao" as const,
  ageText: "8 kg",
  tutorName: "Ana Beatriz Lima",
  tutorPhone: "(11) 95555-0142",
  packageLabel: "Meia diária",
  vaccine,
  lastVisit: null,
});
const list: PetList = {
  today: "2026-12-26",
  now: "2026-12-26T10:00:00Z",
  allPets: 21,
  tutors: 18,
  page: 1,
  pageSize: 10,
  total: 3,
  counts: {
    todos: 21,
    vacina_vencida: 12,
    vacina_30: 3,
    vacina_em_dia: 5,
    vacina_sem_registro: 1,
    saldo_acabando: 2,
    sem_pacote: 4,
  },
  items: [
    pet("p1", "Fred", state("Antirrábica", "2026-12-10", -16, "vencida", "Antirrábica vencida")),
    pet("p2", "Nina", state("V10", "2027-01-05", 10, "vence_em_breve", "V10 vence em 10 dias")),
    pet("p3", "Bob", state(null, null, null, "sem_registro", "Sem carteira")),
  ],
};

beforeEach(() => {
  api.pets.mockResolvedValue(list);
  api.financial.mockResolvedValue({
    period: "mes",
    revenue: 2737520,
    cost: 0,
    grossProfit: 0,
    lines: [{ line: "creche", revenue: 2737520 }],
    byDay: [{ day: "2026-12-01", revenue: 100, sales: 1 }],
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-155 · nenhum par de itens do menu abre a mesma tela", () => {
  it("as páginas de Permissões, Financeiro e Vacinas não reexportam outra tela", () => {
    for (const p of ["permissoes", "financeiro", "vacinas"]) {
      const src = read(`app/app/${p}/page.tsx`);
      expect(src, p).not.toMatch(/export \{ default \} from/);
    }
    expect(read("app/app/permissoes/page.tsx")).toContain("PermissoesPorPapel");
    expect(read("app/app/financeiro/page.tsx")).toContain("FinanceiroPorServico");
    expect(read("app/app/vacinas/page.tsx")).toContain("VacinasCreche");
    expect(read("app/app/vacinas/page.tsx")).not.toContain("PetsTutores");
  });

  it("nenhuma rota do menu reexporta a página de outra rota", () => {
    for (const n of NAV) {
      const dir = n.href.replace(/^\/|\/$/g, "");
      let src = "";
      try {
        src = read(`app/${dir}/page.tsx`);
      } catch {
        continue; // rota de raiz ou sem arquivo próprio
      }
      expect(src, `${n.href} reexporta a tela de outra rota`).not.toMatch(/export \{ default \} from/);
    }
  });
});

describe("PET-155 · Permissões mostra o que cada papel pode", () => {
  it("título próprio, um cartão por papel e Pode / Não pode em cada ação", () => {
    render(<PermissoesPorPapel />);
    expect(screen.getByRole("heading", { name: "Permissões" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Equipe" })).toBeNull();
    for (const papel of ["Dono", "Gerente", "Atendente"]) expect(screen.getByRole("region", { name: papel })).toBeTruthy();
    const atendente = screen.getByRole("region", { name: "Atendente" });
    // atendente não gere a loja nem publica marketing
    const linha = (t: string) => Array.from(atendente.querySelectorAll("li")).find((li) => li.textContent?.includes(t))!;
    expect(linha("Gerir a loja").textContent).toContain("Não pode");
    expect(linha("Publicar marketing").textContent).toContain("Não pode");
    const dono = screen.getByRole("region", { name: "Dono" });
    expect(dono.textContent).not.toContain("Não pode");
    // o papel de quem está logado vem marcado
    expect(screen.getByRole("region", { name: "Gerente" }).textContent).toContain("Você");
  });
});

describe("PET-155 · Financeiro abre o Financeiro por serviço", () => {
  it("tem título próprio e a receita por linha de serviço", async () => {
    render(<FinanceiroPorServico />);
    expect(screen.getByRole("heading", { name: "Financeiro por serviço" })).toBeTruthy();
    expect(await screen.findByText("Receita por linha de serviço")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Relatórios" })).toBeNull();
  });
});

describe("PET-155 · Vacinas mostra qual vacina e a data", () => {
  it("filtros de vacina, sem filtros de pacote e sem subtítulo de saldos", async () => {
    render(<VacinasCreche />);
    await screen.findByText("Fred");
    const chips = screen.getByRole("group", { name: "Filtros de vacina" }).textContent ?? "";
    for (const t of ["Todas", "Vencidas", "Vencem em 30 dias", "Em dia", "Sem carteira"]) expect(chips).toContain(t);
    expect(chips).not.toContain("Saldo acabando");
    expect(chips).not.toContain("Sem pacote");
    expect(document.body.textContent).not.toMatch(/saldos de agora/);
    expect(document.body.textContent).toContain("12 com vacina vencida e 3 vencendo em 30 dias");
  });

  it("os cinco filtros mostram número (0 quando faltar) e a etiqueta cabe numa linha", async () => {
    api.pets.mockResolvedValue({ ...list, counts: { ...list.counts, vacina_em_dia: undefined, vacina_sem_registro: undefined } });
    render(<VacinasCreche />);
    await screen.findByText("Fred");
    const chips = screen.getByRole("group", { name: "Filtros de vacina" }).querySelectorAll("button");
    expect(chips).toHaveLength(5);
    for (const c of Array.from(chips)) expect(c.textContent).not.toContain("–");
    const css = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
    expect(css).toMatch(/\.vac-card \.cr-pill \{ display: inline-flex; align-items: center;[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.vac \.cr-check input\[type="checkbox"\] \{ width: 40px; height: 40px/);
  });

  it("cada cartão traz a vacina e a data que venceu ou vence, como etiqueta", async () => {
    render(<VacinasCreche />);
    await screen.findByText("Fred");
    const fred = screen.getByText("Fred").closest("a")!;
    expect(fred.textContent).toContain("Antirrábica");
    expect(fred.textContent).toContain("Venceu em 10/12/2026");
    expect(fred.textContent).toContain("Vencida há 16 dias");
    expect(fred.getAttribute("href")).toBe("/app/clientes/ficha/?id=p1");
    const nina = screen.getByText("Nina").closest("a")!;
    expect(nina.textContent).toContain("V10");
    expect(nina.textContent).toContain("Vence em 05/01/2027");
    expect(screen.getByText("Bob").closest("a")!.textContent).toContain("Nenhuma vacina registrada");
  });

  it("trocar o filtro pede à API o filtro de vacina escolhido", async () => {
    render(<VacinasCreche />);
    await screen.findByText("Fred");
    expect(api.pets).toHaveBeenLastCalledWith("", "vacina_vencida", 1);
    fireEvent.click(screen.getByRole("button", { name: /Em dia/ }));
    await waitFor(() => expect(api.pets).toHaveBeenLastCalledWith("", "vacina_em_dia", 1));
    fireEvent.click(screen.getByRole("button", { name: /Sem carteira/ }));
    await waitFor(() => expect(api.pets).toHaveBeenLastCalledWith("", "vacina_sem_registro", 1));
  });
});

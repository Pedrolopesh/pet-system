import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CrechePainel, PetListItem } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] },
    },
    can: () => true,
  }),
}));

const painel = vi.fn();
const pets = vi.fn();
vi.mock("@/lib/api", () => ({
  crecheApi: { painel: () => painel(), pets: (_q: string, _f: string, page: number) => pets(page) },
}));

import { PainelCreche } from "@/components/creche/PainelCreche";

afterEach(cleanup);

const usage = (used: number, limit: number | null) => ({ used, limit });
const base: CrechePainel = {
  today: "2027-01-11",
  daycare: usage(32, 40),
  boarding: usage(6, 10),
  transport: { available: true, pets: 14, seats: usage(14, 20) },
  nextClosed: { day: "2027-01-15", note: "Dedetização" },
  week: [
    { day: "2027-01-11", daycare: usage(32, 40), boarding: usage(6, 10), transport: true, situation: "aberta" },
  ],
  tasks: [],
  birthdays: [],
};

const pet = (over: Partial<PetListItem>): PetListItem => ({
  petId: "p1",
  name: "Nina",
  breed: "Beagle",
  species: "cao",
  ageText: "2 anos",
  tutorName: "Ana Lima",
  tutorPhone: "11999990000",
  packageLabel: null,
  vaccine: { state: "em_dia", label: "Em dia", vaccine: null, dueDay: null, days: null },
  lastVisit: null,
  ...over,
});

describe("PET-251: atalhos da tela 01 do PET-170 no Painel da creche", () => {
  beforeEach(() => {
    painel.mockResolvedValue(base);
    pets.mockResolvedValue({ items: [pet({ petId: "p1", name: "Nina" }), pet({ petId: "", name: "Sem id" })], total: 2 });
  });

  it("Rota do dia é um link ativo para a tela 02, sem 'em breve'", async () => {
    render(<PainelCreche />);
    const atalhos = await screen.findByRole("region", { name: "Atalhos" });
    const rota = within(atalhos).getByRole("link", { name: "Rota do dia" });
    expect(rota.getAttribute("href")).toMatch(/\/app\/rota\/?$/);
    expect(within(atalhos).queryByText("em breve")).toBeNull();
  });

  it("Ficha do pet abre a ficha do pet escolhido em um clique", async () => {
    render(<PainelCreche />);
    const atalhos = await screen.findByRole("region", { name: "Atalhos" });
    // Pet sem id válido não entra na escolha.
    expect(within(atalhos).queryByRole("option", { name: "Sem id" })).toBeNull();
    const botao = within(atalhos).getByRole("button", { name: "Ficha do pet" });
    expect((botao as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(atalhos).getByLabelText("Pet"), { target: { value: "p1" } });
    const ficha = await within(atalhos).findByRole("link", { name: "Ficha do pet" });
    expect(ficha.getAttribute("href")).toMatch(/\/app\/clientes\/ficha\/?\?id=p1$/);
  });

  it("sem pets, a ficha fica desativada, sem 'em breve' (a tela já existe)", async () => {
    pets.mockResolvedValue({ items: [], total: 0 });
    render(<PainelCreche />);
    const atalhos = await screen.findByRole("region", { name: "Atalhos" });
    await within(atalhos).findByText("Nenhum pet cadastrado ainda.");
    expect(within(atalhos).queryByText("em breve")).toBeNull();
    expect(within(atalhos).getByRole("button", { name: "Ficha do pet" })).toBeTruthy();
    expect(within(atalhos).queryByRole("link", { name: "Ficha do pet" })).toBeNull();
  });

  it("enquanto os pets carregam e quando a busca falha, não mostra 'em breve'", async () => {
    let falha: (e: Error) => void = () => {};
    pets.mockReturnValue(new Promise((_, rej) => (falha = rej)));
    render(<PainelCreche />);
    const atalhos = await screen.findByRole("region", { name: "Atalhos" });
    expect(within(atalhos).getByText("Carregando os pets…")).toBeTruthy();
    expect(within(atalhos).queryByText("em breve")).toBeNull();
    falha(new Error("rede"));
    await within(atalhos).findByText(/Não deu para carregar os pets/);
    expect(within(atalhos).queryByText("em breve")).toBeNull();
    expect((within(atalhos).getByRole("button", { name: "Ficha do pet" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("creche com mais de 10 pets: busca todas as páginas e o pet da última página pode ser escolhido", async () => {
    const todos = Array.from({ length: 23 }, (_, i) =>
      pet({ petId: `id${i}`, name: i === 22 ? "Zoe" : `Pet ${String(i + 1).padStart(2, "0")}` }),
    );
    pets.mockImplementation((page: number) =>
      Promise.resolve({ items: todos.slice((page - 1) * 10, page * 10), total: 23, page, pageSize: 10 }),
    );
    render(<PainelCreche />);
    const atalhos = await screen.findByRole("region", { name: "Atalhos" });
    await within(atalhos).findByRole("option", { name: "Zoe" });
    expect(within(atalhos).getAllByRole("option")).toHaveLength(24);
    expect(pets).toHaveBeenCalledTimes(3);
    fireEvent.change(within(atalhos).getByLabelText("Pet"), { target: { value: "id22" } });
    const ficha = await within(atalhos).findByRole("link", { name: "Ficha do pet" });
    expect(ficha.getAttribute("href")).toMatch(/\/app\/clientes\/ficha\/?\?id=id22$/);
  });

  it("o /app/ continua com um painel só: sem quadro do Hoje nem blocos repetidos", async () => {
    render(<PainelCreche />);
    await screen.findByRole("region", { name: "Atalhos" });
    expect(screen.getAllByRole("heading", { name: "Próximos 7 dias" })).toHaveLength(1);
    expect(screen.queryByText("Quadro do dia")).toBeNull();
    expect(screen.queryByText("Próximos atendimentos")).toBeNull();
  });

  it("os atalhos não têm cor fixa: a cor vem do tema (--brand/--acao)", () => {
    const fonte = readFileSync(join(process.cwd(), "src/components/creche/PainelCreche.tsx"), "utf8");
    expect(fonte).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    const css = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
    const bloco = css.slice(css.indexOf(".cr-atalhos"));
    expect(bloco).toContain("var(--surface)");
    expect(bloco).toContain("var(--line)");
    expect(bloco).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

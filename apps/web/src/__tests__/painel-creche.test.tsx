import type { CrechePainel } from "@petsystem/contracts";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
vi.mock("@/lib/api", () => ({ crecheApi: { painel: () => painel(), pets: (_q: string, _f: string, page: number) => pets(page) } }));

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
    { day: "2027-01-12", daycare: usage(40, 40), boarding: usage(7, 10), transport: true, situation: "lotada" },
    { day: "2027-01-15", daycare: usage(0, 0), boarding: usage(10, 10), transport: false, situation: "fechada" },
    { day: "2027-01-17", daycare: usage(0, 0), boarding: usage(7, 10), transport: false, situation: "so_hotel" },
  ],
  tasks: [
    {
      id: "vacinas",
      title: "2 pets com vacina vencida",
      detail: "Mel e Thor.",
      action: "Ver pets",
      href: "/app/clientes/",
    },
  ],
  birthdays: ["Mel", "Thor"],
};

describe("Painel da creche (FigCraft PET-24)", () => {
  beforeEach(() => {
    pets.mockResolvedValue({ items: [], total: 0 });
  });
  it("mostra os quatro números de hoje e as linhas dos próximos dias com a situação de cada um", async () => {
    painel.mockResolvedValue(base);
    render(<PainelCreche />);
    expect(await screen.findByText("32 de 40 vagas")).toBeTruthy();
    expect(screen.getAllByText("32 de 40").length).toBeGreaterThan(0);
    expect(screen.getByText("8 vagas livres")).toBeTruthy();
    expect(screen.getAllByText("6 de 10").length).toBeGreaterThan(0);
    expect(screen.getByText("Tem transporte")).toBeTruthy();
    expect(screen.getByText("Dedetização")).toBeTruthy();
    const table = screen.getByRole("table", { name: "Próximos 7 dias" });
    expect(within(table).getByText("Creche lotada")).toBeTruthy();
    expect(within(table).getByText("Fechada")).toBeTruthy();
    expect(within(table).getByText("Só hotel")).toBeTruthy();
    expect(within(table).getAllByText("Aberta")).toHaveLength(1);
  });

  it("lista o que falta resolver e os aniversariantes do dia", async () => {
    painel.mockResolvedValue(base);
    render(<PainelCreche />);
    const todo = await screen.findByRole("heading", { name: "Para resolver" });
    const card = todo.closest("section")!;
    expect(within(card).getByText("2 pets com vacina vencida")).toBeTruthy();
    expect(within(card).getByRole("link", { name: "Ver pets" }).getAttribute("href")).toBe("/app/clientes");
    expect(within(card).getByText(/2 pets fazem aniversário/)).toBeTruthy();
  });

  it("sem limite cadastrado não inventa vagas, e sem pendência diz que está tudo pronto", async () => {
    painel.mockResolvedValue({ ...base, daycare: usage(3, null), tasks: [], birthdays: [], nextClosed: null });
    render(<PainelCreche />);
    expect(await screen.findByText("3 pets")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Definir vagas" }).getAttribute("href")).toMatch(/\/app\/vagas-por-dia/);
    expect(screen.getByText(/Nada pendente/)).toBeTruthy();
    expect(screen.getByText("Nenhum")).toBeTruthy();
  });

  it("erro da API aparece como aviso, sem quebrar a tela", async () => {
    painel.mockRejectedValue(new Error("falhou"));
    render(<PainelCreche />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  });
});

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
  crecheApi: { painel: () => painel(), pets: () => pets() },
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
    pets.mockResolvedValue({ items: [pet({ petId: "p1", name: "Nina" }), pet({ petId: "", name: "Sem id" })] });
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

  it("sem pets, a ficha fica desativada com 'em breve' e não vira link", async () => {
    pets.mockResolvedValue({ items: [] });
    render(<PainelCreche />);
    const atalhos = await screen.findByRole("region", { name: "Atalhos" });
    await waitFor(() => expect(within(atalhos).getByText("em breve")).toBeTruthy());
    expect(within(atalhos).getByRole("button", { name: "Ficha do pet" })).toBeTruthy();
    expect(within(atalhos).queryByRole("link", { name: "Ficha do pet" })).toBeNull();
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

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Quote, QuoteOptions } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ shop: vi.fn(), me: vi.fn(), options: vi.fn(), quote: vi.fn() }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("loja=creche") }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/tutor", () => ({
  publicApi: { shop: api.shop },
  tutorApi: { me: api.me },
  requestsApi: { options: api.options, quote: api.quote },
  tutorToken: { get: () => "t" },
}));
vi.mock("@/components/portal/PortalFrame", () => ({
  PortalFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { TutorReservas, diaCurto } from "@/components/portal/TutorReservas";

const raiz = process.cwd();
const css = readFileSync(join(raiz, "src/styles/creche.css"), "utf8");
const bloco = css.slice(css.indexOf("PET-162"));

const offer = (productId: string, name: string) => ({ productId, name, price: 8000, note: "" });
const options: QuoteOptions = {
  shopName: "CTD - Centro de Treinamento Canino",
  pets: [
    { id: "p1", name: "Nina", breed: "Beagle" },
    { id: "p2", name: "Tobias", breed: "" },
  ],
  daycare: offer("d", "Diária"),
  half: null,
  hotel: offer("h", "Hotel"),
  extras: [],
  transport: [],
  prices: [],
  closedDays: [],
  noVanDays: [],
  customerSince: 2026,
};
const quote: Quote = { lines: [], total: 0, nights: 1, days: 1, checks: [], blocked: null, notes: [], plan: null };

beforeEach(() => {
  api.shop.mockReset().mockResolvedValue({ name: "CTD - Centro de Treinamento Canino", businessTypes: ["creche"] });
  api.me.mockReset().mockResolvedValue({ client: { name: "Marina" } });
  api.options.mockReset().mockResolvedValue(options);
  api.quote.mockReset().mockResolvedValue(quote);
});
afterEach(cleanup);

describe("PET-162 · Portal do tutor, Pedir reserva (ESTILO-A2 11, A3 05)", () => {
  it("títulos do quadro: Pedir reserva, Qual pet?, Qual dia? e Qual serviço?", async () => {
    render(<TutorReservas />);
    expect(await screen.findByRole("heading", { name: "Pedir reserva" })).toBeTruthy();
    expect(screen.getByText("Escolha o pet, o dia e o serviço.", { exact: false })).toBeTruthy();
    for (const t of ["Qual pet?", "Qual dia?", "Qual serviço?"]) expect(screen.getByRole("heading", { name: t })).toBeTruthy();
  });

  it("pets em linhas, com o retrato e a busca; a busca filtra pelo nome", async () => {
    render(<TutorReservas />);
    const grupo = await screen.findByRole("radiogroup", { name: "Pet" });
    expect(within(grupo).getAllByRole("radio").length).toBe(2);
    expect(grupo.querySelectorAll(".pet-portrait").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar pet" }), { target: { value: "tob" } });
    expect(within(grupo).getAllByRole("radio").map((r) => r.textContent)).toEqual(["TobiasSem raça"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar pet" }), { target: { value: "zzz" } });
    expect(screen.getByText("Nenhum pet com esse nome.")).toBeTruthy();
  });

  it("quatro botões de dia, a partir de hoje, no formato 'Sex 25'", async () => {
    expect(diaCurto("2026-12-25")).toBe("Sex 25");
    expect(diaCurto("2026-12-26")).toBe("Sáb 26");
    render(<TutorReservas />);
    const dias = within(await screen.findByRole("group", { name: "Próximos dias" })).getAllByRole("button");
    expect(dias.length).toBe(4);
    for (const d of dias) expect(d.textContent).toMatch(/^(Dom|Seg|Ter|Qua|Qui|Sex|Sáb) \d{2}$/);
  });

  it("tocar num dia da creche marca esse dia e pede o orçamento dele", async () => {
    render(<TutorReservas />);
    fireEvent.click(await screen.findByRole("radio", { name: "Creche" }));
    const dias = within(screen.getByRole("group", { name: "Próximos dias" })).getAllByRole("button");
    fireEvent.click(dias[2]!);
    expect(dias[2]!.getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(api.quote).toHaveBeenCalled());
    const pedido = api.quote.mock.calls.at(-1)?.[1] as { kind: string; days: string[]; startDay: string };
    expect(pedido.kind).toBe("creche");
    expect(pedido.days).toEqual([pedido.startDay]);
  });

  it("serviço em linhas com Creche e Hotel; o marcado ganha o visto", async () => {
    render(<TutorReservas />);
    const grupo = await screen.findByRole("radiogroup", { name: "Tipo de reserva" });
    const [creche, hotel] = within(grupo).getAllByRole("radio");
    expect(creche!.textContent).toBe("Creche");
    expect(hotel!.getAttribute("aria-checked")).toBe("true");
    expect(hotel!.querySelector("svg")).toBeTruthy();
    fireEvent.click(creche!);
    expect(creche!.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Dia da creche")).toBeTruthy();
  });

  it("botão Pedir reserva e menu de baixo (Hoje, Reservar, Mensagens, Meus pets) na creche", async () => {
    render(<TutorReservas />);
    expect(await screen.findByRole("button", { name: "Pedir reserva" })).toBeTruthy();
    const menu = screen.getByRole("navigation", { name: "Portal do tutor" });
    expect(within(menu).getAllByRole("link").map((l) => l.textContent?.trim())).toEqual(["Hoje", "Reservar", "Mensagens", "Meus pets"]);
    expect(within(menu).getByRole("link", { name: "Reservar" }).getAttribute("aria-current")).toBe("page");
  });

  it("CSS: cores do tema, alvos de 44 px e botão fixo só no celular", () => {
    expect(bloco).toContain("var(--barra, var(--theme-dark))");
    expect(bloco).not.toMatch(/background: #/);
    expect(bloco).toMatch(/\.tq-dias button \{ min-height: 48px;/);
    expect(bloco).toMatch(/\.tq-linhas button \{[^}]*min-height: 56px;/);
    expect(bloco).toMatch(/@media \(max-width: 700px\) \{[^}]*\.tq-pets \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(bloco).toMatch(/\.tq-cta \{ position: fixed;/);
    expect(bloco).toMatch(/@media \(min-width: 701px\)/);
    expect(bloco).toMatch(/\.tq-dias \{ display: grid; grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  });
});

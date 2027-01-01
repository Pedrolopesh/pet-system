import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReservasCreche } from "@/components/creche/Reservas";

// Cada seção vira um marcador: o teste confere qual delas está no DOM em cada aba.
vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ title, children }: { title: string; children?: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      {children}
    </header>
  ),
}));
vi.mock("@/components/creche/Pedidos", () => ({ PedidosCreche: () => <section data-testid="secao-pedidos" /> }));
vi.mock("@/components/creche/ReservasVagas", () => ({ VagasDaSemana: () => <section data-testid="secao-vagas-por-dia" /> }));
vi.mock("@/components/creche/Vagas", () => ({ VagasCreche: () => <section data-testid="secao-agenda-vagas" /> }));
vi.mock("@/components/creche/VagasPorDia", () => ({ VagasPorDia: () => <section data-testid="secao-limites" /> }));
vi.mock("@/components/creche/Calendario", () => ({ CalendarioCreche: () => <section data-testid="secao-calendario" /> }));

const SECOES = ["secao-pedidos", "secao-vagas-por-dia", "secao-agenda-vagas", "secao-limites", "secao-calendario"];
const visiveis = () => SECOES.filter((id) => screen.queryByTestId(id));

function telaComputador(computador: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: computador,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

describe("PET-210 · Reservas: uma seção por aba", () => {
  beforeEach(() => telaComputador(true));
  afterEach(cleanup);

  it("no computador, Pedidos mostra só a fila; Vagas por dia só as vagas; Calendário só o calendário", () => {
    render(<ReservasCreche />);
    expect(screen.getByRole("tab", { name: "Pedidos" }).getAttribute("aria-selected")).toBe("true");
    expect(visiveis()).toEqual(["secao-pedidos"]);

    fireEvent.click(screen.getByRole("tab", { name: "Vagas por dia" }));
    expect(screen.getByRole("tab", { name: "Vagas por dia" }).getAttribute("aria-selected")).toBe("true");
    expect(visiveis()).toEqual(["secao-vagas-por-dia", "secao-agenda-vagas"]);
    expect(screen.queryByTestId("secao-pedidos")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Calendário" }));
    expect(visiveis()).toEqual(["secao-calendario"]);

    fireEvent.click(screen.getByRole("tab", { name: "Pedidos" }));
    expect(visiveis()).toEqual(["secao-pedidos"]);
  });

  it("PET-245: a tela Vagas por dia mostra só os limites de cada dia, sem repetir a semana da Agenda de vagas", () => {
    render(<ReservasCreche aba="vagas" vista="dia" />);
    expect(visiveis()).toEqual(["secao-limites"]);
  });

  it("no celular, Pedidos também não traz as vagas por dia", () => {
    telaComputador(false);
    render(<ReservasCreche />);
    expect(visiveis()).toEqual(["secao-pedidos"]);
  });

  it("só 1 painel de aba fica no DOM por vez", () => {
    render(<ReservasCreche />);
    for (const nome of ["Pedidos", "Vagas por dia", "Calendário"]) {
      fireEvent.click(screen.getByRole("tab", { name: nome }));
      expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    }
  });
});

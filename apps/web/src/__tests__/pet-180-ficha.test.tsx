import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
  crecheApi: { ficha: () => Promise.resolve(null) },
  clinicApi: {},
}));

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

import { FichaPet } from "@/components/creche/FichaPet";

afterEach(() => cleanup());

describe("PET-180 · ficha sem pet selecionado", () => {
  it("mostra o aviso centralizado com botão para voltar à lista", () => {
    render(<FichaPet />);
    expect(screen.getByText("Escolha um pet em Pets e tutores.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Ver lista de pets" });
    expect(link.getAttribute("href")).toMatch(/^\/app\/clientes\/?$/);
  });
});

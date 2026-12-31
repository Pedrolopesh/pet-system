import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
let query = "";
let ficha: () => Promise<unknown> = () => Promise.resolve(null);

vi.mock("@/lib/api", () => ({
  crecheApi: { ficha: () => ficha() },
  clinicApi: {},
}));

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
  useRouter: () => ({ replace }),
}));

import { ApiError } from "@/lib/http";
import { FichaPet } from "@/components/creche/FichaPet";

afterEach(() => {
  cleanup();
  replace.mockClear();
  query = "";
});

describe("PET-213 · ficha sem pet vai para a lista", () => {
  it("sem pet escolhido, manda para Pets e tutores em 1 navegação e não mostra erro", async () => {
    render(<FichaPet />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/clientes/"));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Escolha um pet em Pets e tutores.")).toBeNull();
  });

  it("pet que não existe também leva para a lista, sem tela de erro", async () => {
    query = "id=nao-existe";
    ficha = () => Promise.reject(new ApiError(404, "NOT_FOUND", "Pet não encontrado."));
    render(<FichaPet />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/clientes/"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

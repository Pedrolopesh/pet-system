import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ficha = {
  petId: "pet-1",
  name: "Thor",
  breed: "Golden retriever",
  summary: "Golden retriever, macho, 3 anos",
  allergies: "",
  vaccine: { state: "em_dia", label: "Em dia" },
  tutor: { id: "tutor-1", name: "Lucas Andrade", phone: "(11) 99120-4410", email: "" },
  pickup: { own: null, tutor: "", effective: "", missing: true },
  authorized: [],
  pack: null,
  vaccines: [],
  visits: [],
  visitsSummary: "0 visitas neste mês",
};

const setPickup = vi.fn(() => Promise.resolve({ ...ficha, pickup: { own: "Rua Nova, 55", tutor: "", effective: "Rua Nova, 55", missing: false } }));

vi.mock("@/lib/api", () => ({
  crecheApi: { ficha: () => Promise.resolve(ficha), setPickup: (...args: unknown[]) => setPickup(...(args as [])) },
  clinicApi: {},
}));

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("id=pet-1"),
  useRouter: () => ({ replace: vi.fn() }),
}));

import { FichaPet } from "@/components/creche/FichaPet";

afterEach(() => cleanup());

describe("PET-193 · endereço de busca na ficha", () => {
  it("mostra o aviso quando tutor e pet não têm endereço", async () => {
    render(<FichaPet />);
    await waitFor(() => expect(screen.getByText(/Sem endereço de busca/)).toBeTruthy());
    expect(screen.getByText("Endereço de busca")).toBeTruthy();
    expect(screen.getByText(/Endereço só deste pet/)).toBeTruthy();
  });

  it("salva a troca por pet", async () => {
    render(<FichaPet />);
    await waitFor(() => expect(screen.getByText(/Sem endereço de busca/)).toBeTruthy());
    const input = screen.getByPlaceholderText("Ex.: Rua das Flores, 123") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Rua Nova, 55" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar endereço" }));
    await waitFor(() => expect(setPickup).toHaveBeenCalledWith("pet-1", "Rua Nova, 55"));
  });
});

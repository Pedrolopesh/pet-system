import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const base = {
  petId: "pet-1",
  name: "Nina",
  breed: "Shih-tzu",
  summary: "Shih-tzu, fêmea, 4 anos",
  allergies: "",
  vaccine: { state: "em_dia", label: "Em dia" },
  tutor: { id: "tutor-1", name: "Fernanda Castro", phone: "(11) 99120-4410", email: "" },
  authorized: [],
  pack: null,
  vaccines: [],
  visits: [],
  visitsSummary: "0 visitas neste mês",
};
const pick = (own: string | null, tutor: string) => ({
  own,
  tutor,
  effective: own ?? tutor,
  missing: !own && !tutor,
});

let current = { ...base, pickup: pick(null, "") };
const setPickup = vi.fn(async (_id: string, value: string) => {
  current = { ...base, pickup: pick(value || null, current.pickup.tutor) };
  return current;
});

vi.mock("@/lib/api", () => ({
  crecheApi: { ficha: () => Promise.resolve(current), setPickup: (id: string, v: string) => setPickup(id, v) },
  clinicApi: {},
}));
const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("id=pet-1"),
  useRouter: () => ({ replace: vi.fn() }),
}));

import { FichaPet } from "@/components/creche/FichaPet";

// jsdom não implementa <dialog>.showModal/close.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  setPickup.mockClear();
  toast.mockClear();
});

describe("PET-193 e PET-225 · endereço de busca na ficha", () => {
  it("pet e tutor sem endereço: mostra o aviso, e ele some depois de salvar", async () => {
    current = { ...base, pickup: pick(null, "") };
    render(<FichaPet />);
    await waitFor(() => expect(screen.getByText(/Sem endereço de busca/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Adicionar endereço" }));
    expect(await screen.findByRole("heading", { name: "Endereço de busca de Nina" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Outro endereço só para Nina/));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Rua das Flores, 123"), { target: { value: "  Rua do Pet, 50  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar endereço" }));
    await waitFor(() => expect(setPickup).toHaveBeenCalledWith("pet-1", "Rua do Pet, 50"));
    await waitFor(() => expect(screen.queryByText(/Sem endereço de busca/)).toBeNull());
    expect(screen.getByText("Rua do Pet, 50")).toBeTruthy();
    expect(screen.getByText(/endereço só deste pet/)).toBeTruthy();
    expect(toast).toHaveBeenCalledWith("Endereço de busca salvo.", "ok");
  });

  it("pet sem endereço próprio mostra o do tutor, marcado como herdado", async () => {
    current = { ...base, pickup: pick(null, "Rua do Tutor, 200") };
    render(<FichaPet />);
    expect(await screen.findByText("Rua do Tutor, 200")).toBeTruthy();
    expect(screen.getByText(/endereço do tutor/)).toBeTruthy();
    expect(screen.queryByText(/Sem endereço de busca/)).toBeNull();
  });

  it("Usar o do tutor limpa o endereço do pet e a ficha volta ao do tutor", async () => {
    current = { ...base, pickup: pick("Rua do Pet, 50", "Rua do Tutor, 200") };
    render(<FichaPet />);
    expect(await screen.findByText("Rua do Pet, 50")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Trocar endereço" }));
    fireEvent.click(await screen.findByLabelText(/Usar o endereço do tutor/));
    fireEvent.click(screen.getByRole("button", { name: "Usar o do tutor" }));
    await waitFor(() => expect(setPickup).toHaveBeenCalledWith("pet-1", ""));
    expect(await screen.findByText("Rua do Tutor, 200")).toBeTruthy();
    expect(screen.getByText(/endereço do tutor/)).toBeTruthy();
  });

  it("erro da API aparece no painel, sem fechar", async () => {
    current = { ...base, pickup: pick(null, "Rua do Tutor, 200") };
    setPickup.mockRejectedValueOnce(new Error("falhou"));
    render(<FichaPet />);
    fireEvent.click(await screen.findByRole("button", { name: "Trocar endereço" }));
    fireEvent.click(await screen.findByLabelText(/Outro endereço só para Nina/));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Rua das Flores, 123"), { target: { value: "Rua X, 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar endereço" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Endereço de busca de Nina" })).toBeTruthy();
  });
});

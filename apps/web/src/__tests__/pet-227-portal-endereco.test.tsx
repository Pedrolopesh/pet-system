import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("loja=ctd"), useRouter: () => ({ push: vi.fn() }) }));

let address = "";
const save = vi.fn(async (_slug: string, value: string) => {
  address = value;
  return meBody();
});
const meBody = () => ({
  client: { name: "Marina Alves", pickupAddress: address },
  pets: [{ id: "1", name: "Luna", species: "gato", breed: "", vaccines: [], pickupAddress: null }],
  upcoming: [],
  past: [],
  notices: [],
});

vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  publicApi: {
    shop: () => Promise.resolve({ name: "CTD - Centro de Treinamento Canino", isDemo: false, cancelNoticeHours: 24, businessTypes: ["creche"] }),
  },
  tutorApi: {
    me: () => Promise.resolve(meBody()),
    pickupAddress: (slug: string, value: string) => save(slug, value),
  },
}));

import { TutorArea } from "@/components/portal/TutorArea";
import { ToastProvider } from "@/lib/toast";

beforeEach(() => {
  address = "";
  localStorage.setItem("petsystem.tutor.ctd", "tok");
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  save.mockClear();
});

const open = async () => {
  render(
    <ToastProvider>
      <TutorArea />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { name: "Oi, Marina" });
  const menu = screen.getByRole("navigation", { name: "Portal do tutor" });
  fireEvent.click(Array.from(menu.querySelectorAll("button")).find((b) => /Mais/.test(b.textContent ?? ""))!);
  fireEvent.click(await screen.findByRole("button", { name: /Endereço de busca/ }));
};

describe("PET-227 · Endereço de busca no portal (PET-170 tela 12)", () => {
  it("Mais tem o item Endereço de busca; vazio mostra o aviso e salvar faz o aviso sumir", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Endereço de busca" })).toBeTruthy();
    expect(screen.getByText("Rua e número")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/Sem endereço de busca/);
    fireEvent.change(screen.getByPlaceholderText("Ex.: Rua das Flores, 123"), { target: { value: "  Rua Sete de Setembro, 88  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar endereço" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("ctd", "Rua Sete de Setembro, 88"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("ao reabrir a tela mostra o valor salvo, sem campo por pet", async () => {
    address = "Rua Sete de Setembro, 88";
    await open();
    expect((screen.getByPlaceholderText("Ex.: Rua das Flores, 123") as HTMLInputElement).value).toBe("Rua Sete de Setembro, 88");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByText(/O carro da creche busca e entrega Luna aqui/)).toBeTruthy();
  });

  it("o campo limita o texto a 200 caracteres", async () => {
    await open();
    expect((screen.getByPlaceholderText("Ex.: Rua das Flores, 123") as HTMLInputElement).maxLength).toBe(200);
  });

  it("← Mais volta ao menu", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "← Mais" }));
    expect(await screen.findByRole("heading", { name: "Mais" })).toBeTruthy();
  });
});

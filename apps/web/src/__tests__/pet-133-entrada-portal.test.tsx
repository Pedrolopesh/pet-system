import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("loja=creche-teste"), useRouter: () => ({ push: vi.fn() }) }));

const addPet = vi.fn();
let servicos: unknown[] = [];
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  publicApi: {
    shop: () =>
      Promise.resolve({ name: "Creche Teste", isDemo: false, cancelNoticeHours: 24, bookingWindowDays: 14, businessTypes: ["creche"], services: servicos }),
  },
  tutorApi: {
    me: () =>
      Promise.resolve({
        client: { name: "Ana Souza" },
        pets: [{ id: "p1", name: "Luna", species: "gato", breed: "", vaccines: [] }],
        upcoming: [],
        past: [],
        notices: [],
      }),
    addPet: (...args: unknown[]) => addPet(...args),
  },
  tutorToken: { get: () => "t", set: vi.fn(), clear: vi.fn() },
}));

import { BookingFlow } from "@/components/portal/BookingFlow";
import { TutorArea } from "@/components/portal/TutorArea";
import { initials } from "@/lib/format";
import { nomeLugar } from "@/lib/theme";
import { ToastProvider } from "@/lib/toast";

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  addPet.mockReset();
});
afterEach(cleanup);

describe("PET-133 · entrada, portal do tutor e agendamento online", () => {
  it("creche sem serviço online explica o que houve e leva à área do tutor", async () => {
    servicos = [];
    render(<BookingFlow />);
    expect(await screen.findByText("Esta creche ainda não recebe agendamento online")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir para a minha área" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bloja\b/i);
  });

  it("não cadastra o mesmo pet duas vezes e diz o que fazer", async () => {
    render(
      <ToastProvider>
        <TutorArea />
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Pets e vacinas" }));
    fireEvent.click(await screen.findByRole("button", { name: /Cadastrar outro pet/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: " luna " } });
    fireEvent.change(screen.getByLabelText("Espécie"), { target: { value: "gato" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText(/Você já tem luna cadastrado\. Mude o nome/)).toBeTruthy();
    expect(addPet).not.toHaveBeenCalled();
  });

  it("iniciais ignoram pontuação e o termo certo é creche", () => {
    expect(initials("«Dog» & Cia. Feliz")).toBe("DC");
    expect(nomeLugar(["creche"])).toBe("creche");
    expect(nomeLugar(["petshop"])).toBe("loja");
  });
});

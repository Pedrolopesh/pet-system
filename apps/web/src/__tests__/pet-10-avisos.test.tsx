import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ role: "dono" }));
const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), list: vi.fn() }));
const params = vi.hoisted(() => ({ value: "" }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(params.value) }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { shop: { isDemo: false } },
    can: () => session.role !== "atendente",
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  vaccineRemindersApi: { get: api.get, update: api.update },
  noticesApi: { list: api.list, send: vi.fn() },
}));

import AvisosPage from "@/app/app/avisos/page";
import { AvisosDeVacina } from "@/components/creche/AvisosDeVacina";

beforeEach(() => {
  session.role = "dono";
  params.value = "";
  api.get.mockReset().mockResolvedValue({ enabled: false, daysBefore: 30, repeatDays: 7 });
  api.update.mockReset().mockImplementation(async (body) => body);
  api.list.mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

describe("PET-10 telas de aviso", () => {
  it("bloco começa desligado, com 30 e 7, e salva o que a dona escolhe", async () => {
    render(<AvisosDeVacina />);
    const toggle = (await screen.findByLabelText("Avisar tutores por e-mail")) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    const before = screen.getByLabelText("Avisar quantos dias antes") as HTMLInputElement;
    expect(before.value).toBe("30");
    expect((screen.getByLabelText("Repetir a cada quantos dias") as HTMLInputElement).value).toBe("7");
    fireEvent.click(toggle);
    fireEvent.change(before, { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith({ enabled: true, daysBefore: 15, repeatDays: 7 }));
  });

  it("atendente não vê o bloco", () => {
    session.role = "atendente";
    const { container } = render(<AvisosDeVacina />);
    expect(container.innerHTML).toBe("");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("Avisos abre com a data que veio do Calendário", async () => {
    params.value = "dia=2026-11-20";
    render(<AvisosPage />);
    const day = (await screen.findByLabelText("Dia relacionado (opcional)")) as HTMLInputElement;
    expect(day.value).toBe("2026-11-20");
  });
});

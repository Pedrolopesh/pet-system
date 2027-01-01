import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: { shop: { isDemo: false, businessTypes: ["creche"] } }, can: () => true }),
}));
const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));

const cap = vi.hoisted(() => ({
  occupancy: vi.fn(),
  exceptions: vi.fn(),
  settings: vi.fn(),
  setSettings: vi.fn(),
  createException: vi.fn(),
  updateException: vi.fn(),
  deleteException: vi.fn(),
}));
const cal = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
const notices = vi.hoisted(() => ({ list: vi.fn(), send: vi.fn() }));
const crecheApi = vi.hoisted(() => ({ closeDay: vi.fn(), reopenDay: vi.fn() }));
vi.mock("@/lib/api", () => ({ capacityApi: cap, calendarApi: cal, noticesApi: notices, crecheApi }));

import { CalendarioCreche } from "@/components/creche/Calendario";
import { VagasPorDia } from "@/components/creche/VagasPorDia";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => {
  vi.clearAllMocks();
  cal.list.mockResolvedValue([]);
  cap.occupancy.mockResolvedValue([]);
  cap.settings.mockResolvedValue({ daycareCapacity: 30, boardingCapacity: 12, transportSeats: 8 });
  cap.exceptions.mockResolvedValue([
    { id: "e1", day: "2027-01-15", daycareCapacity: 0, boardingCapacity: null, transportSeats: 0, note: "Dedetização" },
  ]);
});
afterEach(cleanup);

describe("Vagas por dia", () => {
  it("mostra os limites e as exceções e salva os limites", async () => {
    cap.setSettings.mockResolvedValue({});
    render(<VagasPorDia />);
    expect(await screen.findByText("Dedetização")).toBeTruthy();
    expect(screen.getByText("Creche fechada")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Mudar o teto de encaixe em Regras da creche" });
    expect(link.getAttribute("href")).toContain("#regras");
    fireEvent.change(screen.getByLabelText("Vagas de creche"), { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar limites" }));
    await waitFor(() =>
      expect(cap.setSettings).toHaveBeenCalledWith({ daycareCapacity: 35, boardingCapacity: 12, transportSeats: 8 }),
    );
  });
});

describe("Calendário", () => {
  it("fechar um dia sem reservas fecha pela API de fechar dia (PET-266)", async () => {
    crecheApi.closeDay.mockResolvedValue({ day: "2027-01-15", reservations: 0, action: null, released: 0, emailed: [], whatsapp: [] });
    render(<CalendarioCreche />);
    await waitFor(() => expect(cal.list).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Fechar um dia" }));
    fireEvent.change(await screen.findByLabelText("Dia"), { target: { value: "2027-01-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
    await waitFor(() => expect(crecheApi.closeDay).toHaveBeenCalledWith({ day: "2027-01-15", action: undefined, confirm: false }));
  });
});

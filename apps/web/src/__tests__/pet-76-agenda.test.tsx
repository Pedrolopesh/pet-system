import type { Client, Product } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ create: vi.fn(), vagasPet: vi.fn() }));

vi.mock("@/lib/api", () => ({
  agendaApi: { create: api.create },
  crecheApi: { vagasPet: api.vagasPet },
}));

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { AppointmentForm } from "@/components/app/AppointmentForm";

const client = { id: "c1", name: "Ana Souza", pets: [{ id: "p1", name: "Thor", breed: "" }] } as unknown as Client;
const service = {
  id: "s1",
  name: "Diária",
  price: 8000,
  durationMinutes: 540,
  serviceLine: "creche",
  occupiesSlot: true,
} as unknown as Product;

beforeEach(() => {
  api.create.mockReset().mockResolvedValue({ id: "a1" });
  api.vagasPet.mockReset().mockResolvedValue({ plan: { used: 3, limit: 3, dayIncluded: false } });
});
afterEach(cleanup);

// O rascunho é de 31/12/2026: o relógio fica na véspera para o dia não virar passado.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-30T12:00:00-03:00"));

describe("PET-76 novo agendamento na Agenda", () => {
  it("mostra o contador e só agenda o 4º dia com a diária avulsa aceita", async () => {
    render(
      <AppointmentForm
        draft={{ day: "2026-12-31", minute: 480, employeeId: null }}
        clients={[client]}
        services={[service]}
        employees={[]}
        opensAt="08:00"
        closesAt="19:00"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Ana Souza"));
    expect(await screen.findByText("Mensal: 3 de 3 nesta semana")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Agendar" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button);
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ single: true })));
  });
});

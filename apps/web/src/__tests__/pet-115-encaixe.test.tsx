import type { Client, Product } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ create: vi.fn(), vagasPet: vi.fn() }));

vi.mock("@/lib/api", () => ({ agendaApi: { create: api.create }, crecheApi: { vagasPet: api.vagasPet } }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { AppointmentForm } from "@/components/app/AppointmentForm";
import { ApiError } from "@/lib/http";

const client = { id: "c1", name: "Ana Souza", pets: [{ id: "p1", name: "Thor", breed: "" }] } as unknown as Client;
const service = { id: "s1", name: "Diária", price: 8000, durationMinutes: 540 } as unknown as Product;
const WARNING = "Acima do limite (Creche 31/12). Confirme para encaixar.";

async function schedule() {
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
  fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
}

beforeEach(() => {
  api.create.mockReset().mockResolvedValue({ id: "a1" });
  api.vagasPet.mockReset();
});
afterEach(cleanup);

// O rascunho é de 31/12/2026: o relógio fica na véspera para o dia não virar passado.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-30T12:00:00-03:00"));

describe("PET-115 encaixe em dia lotado", () => {
  it("confirma o encaixe por um botão na própria tela", async () => {
    api.create.mockRejectedValueOnce(new ApiError(409, "CAPACITY_FULL", WARNING, { needsConfirmation: true }));
    await schedule();
    expect(await screen.findByText(WARNING)).toBeTruthy();
    expect(api.create.mock.calls[0]![0]).not.toHaveProperty("confirmOverCapacity");

    fireEvent.click(screen.getByRole("button", { name: "Confirmar encaixe" }));
    await waitFor(() => expect(api.create).toHaveBeenLastCalledWith(expect.objectContaining({ confirmOverCapacity: true })));
  });

  it("o aviso some quando o pedido muda", async () => {
    api.create.mockRejectedValueOnce(new ApiError(409, "CAPACITY_FULL", WARNING, { needsConfirmation: true }));
    await schedule();
    await screen.findByRole("button", { name: "Confirmar encaixe" });
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "2027-01-04" } });
    expect(screen.queryByRole("button", { name: "Confirmar encaixe" })).toBeNull();
  });

  it("quem não pode encaixar vê só a mensagem, sem o botão", async () => {
    api.create.mockRejectedValueOnce(new ApiError(409, "CAPACITY_FULL", "Dia lotado."));
    await schedule();
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Confirmar encaixe" })).toBeNull();
  });
});

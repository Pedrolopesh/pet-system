import type { Pacotes } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ pacotes: vi.fn(), sellPackage: vi.fn(), vagasPet: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("pet=p1") }));
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("@/lib/api", () => ({ crecheApi: api }));
vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { PacotesCreche } from "@/components/creche/Pacotes";

const data: Pacotes = {
  today: "2026-12-24",
  now: "2026-12-24T12:00:00.000Z",
  activeCount: 1,
  types: [{ productId: "m1", name: "Mensal 3x", price: 40000, days: null, validityDays: 30, kind: "mensal", pets: 1 }],
  balances: [
    {
      petId: "p1",
      petName: "Thor",
      tutorName: "Ana Souza",
      packageName: "Mensal 3x",
      left: null,
      total: null,
      expiresAt: "2027-01-23",
      state: "ok",
    },
  ],
};

beforeEach(() => {
  toast.mockReset();
  api.pacotes.mockReset().mockResolvedValue(data);
  api.vagasPet.mockReset().mockResolvedValue({ petName: "Thor", breed: "", tutorName: "Ana Souza" });
  api.sellPackage.mockReset().mockResolvedValue({ saleId: "s1", petName: "Thor", available: null });
});
afterEach(cleanup);

describe("PET-115 mensal na tela de saldos", () => {
  it("lista o mensal, sem 'null' e sem dizer que nada foi vendido", async () => {
    render(<PacotesCreche />);
    expect(await screen.findByText(/vale até 23\/01/)).toBeTruthy();
    expect(screen.getByText("Mensal")).toBeTruthy();
    expect(screen.queryByText("Nenhum pacote vendido ainda")).toBeNull();
    expect(document.body.textContent).not.toContain("null");
  });

  it("a venda do mensal não fala em saldo de diárias", async () => {
    render(<PacotesCreche />);
    const confirm = await screen.findByRole("button", { name: /Confirmar venda/ });
    await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(confirm);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Mensal vendido para Thor.", "ok"));
  });
});

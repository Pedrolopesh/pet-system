import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const sessao = vi.hoisted(() => ({ manage: true }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => sessao.manage }) }));
const api = vi.hoisted(() => ({ desfazerPagamento: vi.fn(async () => ({})), registrarPagamento: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

import { Pagamentos } from "@/components/creche/Pagamentos";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};
afterEach(() => {
  cleanup();
  sessao.manage = true;
});

const pago = { id: "r1", petName: "Thor", title: "Creche", total: 8000, status: "confirmada", payment: { amount: 8000, day: "2026-12-31" } } as never;

describe("Desfazer pagamento", () => {
  it("pede confirmação antes de apagar a anotação", async () => {
    const onSaved = vi.fn();
    render(<Pagamentos items={[pago]} today="2027-01-01" onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: "Desfazer pagamento de Thor, Creche" }));
    expect(api.desfazerPagamento).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer pagamento" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.desfazerPagamento).toHaveBeenCalledWith("r1");
  });

  it("quem não é dono nem gerente não vê o botão", () => {
    sessao.manage = false;
    render(<Pagamentos items={[pago]} today="2027-01-01" onSaved={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
  });
});

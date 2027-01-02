import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const invite = vi.fn(async (_body: unknown) => ({
  driverId: "d1",
  name: "Wesley Pinto",
  phone: "11987654321",
  phoneMasked: "(11) *****-4321",
  code: "123456",
  expiresInSeconds: 900,
}));
vi.mock("@/lib/api", () => ({ driversApi: { invite: (b: unknown) => invite(b), reissue: vi.fn() } }));
vi.mock("@/lib/session", () => ({ useSession: () => ({ me: { shop: { slug: "ctd", name: "CTD" } } }) }));

import { ConvidarMotorista } from "@/components/app/ConvidarMotorista";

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
  invite.mockClear();
});

describe("PET-278 · tela 13, convidar motorista", () => {
  it("convida com nome e celular e o botão copia o link do motorista", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const onInvited = vi.fn();
    render(<ConvidarMotorista open onClose={() => undefined} onInvited={onInvited} />);
    expect(screen.getByRole("dialog", { name: "Convidar pessoa" })).toBeTruthy();
    expect(screen.getByText("O motorista vê")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Wesley Pinto" } });
    fireEvent.change(screen.getByLabelText(/Celular com DDD/), { target: { value: "(11) 98765-4321" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    await waitFor(() => expect(invite).toHaveBeenCalledTimes(1));
    // só nome e celular: o convite não manda papel nem senha
    expect(Object.keys(invite.mock.calls[0]![0] as object).sort()).toEqual(["name", "phone"]);
    expect(onInvited).toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const link = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(link).toContain("loja=ctd");
    expect(await screen.findByRole("button", { name: "Link copiado" })).toBeTruthy();
  });

  it("nome vazio avisa o que fazer e não convida", () => {
    render(<ConvidarMotorista open onClose={() => undefined} onInvited={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect(screen.getByText("Preencha o nome do motorista.")).toBeTruthy();
    expect(invite).not.toHaveBeenCalled();
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: { shop: { businessTypes: ["creche"] } }, can: (p: string) => p === "manageShop" }),
}));
const api = vi.hoisted(() => ({ list: vi.fn(async () => []), create: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/api", () => ({ employeesApi: api, driversApi: { list: vi.fn(async () => []) } }));

import TeamPage from "@/app/app/equipe/page";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};
afterEach(cleanup);

describe("Equipe: salvar sem nome", () => {
  it("avisa junto do campo, marca o campo e não grava", async () => {
    render(<TeamPage />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Adicionar profissional/ }))[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(screen.getByRole("alert").textContent).toBe("Preencha o nome do profissional.");
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    expect(api.create).not.toHaveBeenCalled();
  });
});

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/lib/toast";

vi.mock("@/lib/api", () => ({
  clientsApi: {
    list: () => Promise.resolve([]),
    get: () => Promise.resolve(null),
    create: () => Promise.resolve({}),
    update: () => Promise.resolve({}),
    remove: () => Promise.resolve(),
    petPhoto: () => Promise.resolve({}),
    supportCount: () => Promise.resolve({ conversations: 0 }),
  },
  salesApi: { list: () => Promise.resolve({ items: [] }) },
}));

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/clientes/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

import { ClientsBoard } from "@/components/app/ClientsBoard";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-180 · busca sem resultado em /app/clientes/", () => {
  it("Cadastrar pet novo abre o formulário mesmo com a página já aberta", async () => {
    render(
      <ToastProvider>
        <ClientsBoard />
      </ToastProvider>,
    );
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "Zzz" } });
    const botao = await screen.findByRole("button", { name: "Cadastrar pet novo" });
    fireEvent.click(botao);
    expect(await screen.findByRole("dialog", { name: "Novo cliente" })).toBeTruthy();
  });
});

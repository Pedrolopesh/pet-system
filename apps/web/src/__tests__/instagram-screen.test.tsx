import type { Client, InstagramStatus } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/lib/toast";

/** O que a API devolve em cada teste. */
let current: InstagramStatus;
const status = vi.fn(() => Promise.resolve(current));
const mark = vi.fn((_id: string, _petId: string) => Promise.resolve({ ok: true as const }));
const dismiss = vi.fn((_id: string) => Promise.resolve({ ok: true as const }));
const disconnect = vi.fn(() => Promise.resolve({ ok: true as const }));
const connect = vi.fn(() => Promise.resolve({ state: "aguardando_aprovacao" as const, message: "" }));
const clients = vi.fn(() =>
  Promise.resolve([
    { id: "c1", name: "Ana", email: "ana@exemplo.com", phone: "", notes: "", createdAt: "", pets: [{ id: "p1", name: "Bidu", species: "cao" }] },
  ]),
);
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  instagramApi: {
    status: () => status(),
    settings: () => Promise.reject(new Error("sem api")),
    setSettings: vi.fn(),
    connect: () => connect(),
    disconnect: () => disconnect(),
    mark: (id: string, petId: string) => mark(id, petId),
    dismiss: (id: string) => dismiss(id),
  },
  clientsApi: { list: () => clients() },
}));

import { InstagramScreen } from "@/components/app/InstagramScreen";
import { InstagramSettingsCard } from "@/components/app/InstagramSettingsCard";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const item = (over: Partial<InstagramStatus["queue"][number]> = {}): InstagramStatus["queue"][number] => ({
  id: "i1",
  kind: "story",
  externalId: "s-1",
  permalink: null,
  caption: "Corrida da manhã",
  publishedAt: null,
  importedAt: "2026-11-10T15:00:00.000Z",
  media: [],
  stale: false,
  ...over,
});

const base = (over: Partial<InstagramStatus> = {}): InstagramStatus => ({
  state: "aguardando_aprovacao",
  intervalMinutes: 120,
  canEdit: true,
  lastSyncAt: null,
  lastSyncError: null,
  queue: [],
  ...over,
});

const renderScreen = () =>
  render(
    <ToastProvider>
      <InstagramScreen />
    </ToastProvider>,
  );

/** Rótulos dos badges da tela, na ordem em que aparecem. */
const badges = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll(".badge"), (b) => b.textContent!);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("tela Instagram da creche", () => {
  it("a dona vê o estado e os botões Conectar e Desconectar", async () => {
    current = base({ state: "aguardando_aprovacao" });
    const { container } = renderScreen();
    await screen.findByText("Conexão com o Instagram");
    expect(badges(container)).toEqual(["Aguardando aprovação da Meta"]);
    expect(screen.getByText(/Aguardando aprovação da Meta\. Enquanto isso/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeTruthy();
    expect(screen.queryByText("Só a dona conecta")).toBeNull();
  });

  it("quem não é a dona vê a tela em somente leitura", async () => {
    current = base({ canEdit: false, state: "ativa" });
    const { container } = renderScreen();
    await screen.findByText("Conexão com o Instagram");
    expect(badges(container)).toEqual(["Só a dona conecta", "Conectada"]);
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Desconectar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Descartar" })).toBeNull();
  });

  it("item parado na fila há mais de 2h dispara o alerta", async () => {
    current = base({ queue: [item(), item({ id: "i2", caption: "Volta do parque", stale: true })] });
    const { container } = renderScreen();
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("1 item parado");
    expect(alerta.textContent).toContain("2h");
    expect(screen.getByText("Corrida da manhã")).toBeTruthy();
    expect(container.querySelectorAll(".instagram-item.stale")).toHaveLength(1);
  });

  it("a fila vazia mostra o aviso e nada de alerta", async () => {
    current = base({ state: "ativa" });
    renderScreen();
    expect(await screen.findByText("Nada na fila")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("marcar o pet abre a busca e manda o pet escolhido para a API", async () => {
    current = base({ queue: [item()] });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: /Marcar pet/ }));
    const modal = await screen.findByRole("dialog", { name: "Marcar o pet deste post" });
    const busca = within(modal).getByLabelText("Buscar pet ou tutor");
    fireEvent.change(busca, { target: { value: "mel" } });
    expect(within(modal).getByText("Nenhum pet encontrado.")).toBeTruthy();
    fireEvent.change(busca, { target: { value: "ana" } });
    fireEvent.click(within(modal).getByText("Bidu"));
    await waitFor(() => expect(mark).toHaveBeenCalledWith("i1", "p1"));
  });

  it("desconectar pede confirmação e só chama a API depois do segundo clique", async () => {
    current = base({ state: "ativa" });
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Desconectar" }));
    const dialog = await screen.findByRole("dialog", { name: "Desconectar o Instagram?" });
    expect(within(dialog).getByText(/A busca para e o acesso é invalidado/)).toBeTruthy();
    expect(disconnect).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(disconnect).toHaveBeenCalled());
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("seção Instagram nas configurações", () => {
  const renderCard = (canEdit: boolean) =>
    render(
      <ToastProvider>
        <InstagramSettingsCard
          connection={base({ state: "aguardando_aprovacao", canEdit })}
          canEdit={canEdit}
          onSaved={() => undefined}
        />
      </ToastProvider>,
    );

  it("a dona conecta e vê que espera a aprovação da Meta", async () => {
    const { container } = renderCard(true);
    expect(badges(container)).toEqual(["Aguardando aprovação da Meta"]);
    expect(screen.getByText(/A busca roda a cada 2 h/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(connect).toHaveBeenCalled());
    expect(screen.getByRole("link", { name: /Fila para marcar/ })).toBeTruthy();
  });

  it("quem não é a dona vê a seção sem os botões", () => {
    const { container } = renderCard(false);
    expect(badges(container)).toEqual(["Aguardando aprovação da Meta"]);
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Desconectar" })).toBeNull();
  });
});
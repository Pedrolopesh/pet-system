import type {
  Client,
  ClientDetail,
  Sale,
  SupportConversation,
  SupportThread,
  TutorConversation,
} from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/http";
import { ToastProvider } from "@/lib/toast";

/** O que a API de atendimento devolve em cada teste. */
let portalThread: TutorConversation;
const portalSend = vi.fn((_body: string) => Promise.resolve(portalThread));
const panelList = vi.fn(() => Promise.resolve(conversations));
const panelThread = vi.fn((id: string) => Promise.resolve(threadById.get(id) ?? null));
const panelReply = vi.fn((_id: string, body: string) =>
  Promise.resolve({ ...(threadById.get("c1") as SupportThread), messages: [...(threadById.get("c1")?.messages ?? []), { id: "m9", sender: "creche" as const, body, createdAt: "2026-11-10T15:05:00.000Z", needsReply: false }] }),
);
const threadById = new Map<string, SupportThread>();
let conversations: SupportConversation[] = [];

const clientsApiRemove = vi.fn((_id: string, _confirm = false) => Promise.resolve());
const clientsApiCount = vi.fn((_id: string) => Promise.resolve({ conversations: 4 }));
const clientList = vi.fn(() => Promise.resolve([client as Client]));
const clientDetail = vi.fn(() => Promise.resolve(client as ClientDetail));

vi.mock("@/lib/tutor", async (orig) => {
  const real = await orig<typeof import("@/lib/tutor")>();
  return {
    ...real,
    tutorApi: {
      ...real.tutorApi,
      support: {
        thread: () => Promise.resolve(portalThread),
        send: (_slug: string, body: string) => portalSend(body),
      },
    },
  };
});

vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  supportApi: {
    list: () => panelList(),
    thread: (id: string) => panelThread(id),
    reply: (id: string, body: string) => panelReply(id, body),
  },
  clientsApi: {
    list: () => clientList(),
    get: () => clientDetail(),
    supportCount: (id: string) => clientsApiCount(id),
    remove: (id: string, confirm = false) => clientsApiRemove(id, confirm),
  },
  salesApi: { list: () => Promise.resolve({ items: [] as Sale[], total: 0, page: 1, pageSize: 10 }) },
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
import { SupportBoard } from "@/components/app/SupportBoard";
import { TutorSupport } from "@/components/portal/TutorSupport";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};
// O jsdom também não tem scrollIntoView(): a bolha nova da conversa rola para ficar visível.
Element.prototype.scrollIntoView = function scrollIntoView(): void {};

const msg = (
  id: string,
  sender: "tutor" | "agente" | "creche",
  body: string,
  over: Partial<TutorConversation["messages"][number]> = {},
): TutorConversation["messages"][number] => ({ id, sender, body, createdAt: "2026-11-10T15:00:00.000Z", needsReply: false, ...over });

const conv = (messages: TutorConversation["messages"]): TutorConversation => ({
  id: "cv1",
  channel: "portal",
  messages,
});

const panelConversation = (over: Partial<SupportConversation> = {}): SupportConversation => ({
  id: "c1",
  channel: "portal",
  clientName: "Ana Tutora",
  tutorEmail: "ana@exemplo.com",
  lastMessageAt: "2026-11-10T14:50:00.000Z",
  pending: 0,
  lastMessage: { sender: "tutor", body: "tem vaga dia 20/01?", createdAt: "2026-11-10T14:50:00.000Z" },
  ...over,
});

const client: ClientDetail = {
  id: "cl1",
  name: "Ana Tutora",
  phone: "48999990000",
  email: "ana@exemplo.com",
  notes: "",
  pickupAddress: "",
  createdAt: "2026-11-01T12:00:00.000Z",
  balance: 0,
  pets: [],
  stats: { purchases: 0, spent: 0, lastPurchaseAt: null },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  threadById.clear();
});

describe("aba Fale com a creche no portal do tutor", () => {
  it("mostra a conversa e envia a mensagem", async () => {
    portalThread = conv([
      msg("m1", "tutor", "quanto custa a diária?", { needsReply: false }),
      msg("m2", "agente", "A diária de creche sai por R$ 75,00."),
    ]);
    render(<TutorSupport slug="cta" shopName="CTD" />);
    expect(await screen.findByText("quanto custa a diária?")).toBeTruthy();
    expect(screen.getByText(/Assistente ·/)).toBeTruthy();
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "tem vaga dia 20/01?" } });
    portalThread = conv([
      ...portalThread.messages,
      msg("m3", "tutor", "tem vaga dia 20/01?", { needsReply: true }),
      msg("m4", "agente", "Recebi, a creche responde em breve."),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(portalSend).toHaveBeenCalledWith("tem vaga dia 20/01?"));
    expect(await screen.findByText("Recebi, a creche responde em breve.")).toBeTruthy();
  });
});

describe("atendimento no painel da creche", () => {
  it("lista as conversas com o pendente, abre e responde", async () => {
    conversations = [
      panelConversation({ pending: 1 }),
      panelConversation({ id: "c2", clientName: "Beto", pending: 0, lastMessage: null }),
    ];
    threadById.set("c1", {
      ...panelConversation({ pending: 1 }),
      lastMessage: null,
      messages: [
        msg("m1", "tutor", "tem vaga dia 20/01?", { needsReply: true }),
        msg("m2", "agente", "Recebi, a creche responde em breve."),
      ],
    });
    render(
      <ToastProvider>
        <SupportBoard />
      </ToastProvider>,
    );
    expect(await screen.findByText("Ana Tutora")).toBeTruthy();
    expect(screen.getByText("1 pendente")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Ana Tutora/ }));
    expect(await screen.findByText("Recebi, a creche responde em breve.")).toBeTruthy();
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "Temos vaga sim!" } });
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    await waitFor(() => expect(panelReply).toHaveBeenCalledWith("c1", "Temos vaga sim!"));
  });
});

describe("apagar cliente com conversas no atendimento", () => {
  it("mostra a contagem e só apaga com a confirmação", async () => {
    // Sem confirm a API barra a exclusão com 409 e a contagem (a rede fica como backstop).
    clientsApiRemove.mockImplementation((_id: string, confirm = false) =>
      confirm
        ? Promise.resolve()
        : Promise.reject(
            new ApiError(409, "CONFIRM_REQUIRED", "Este cliente tem 4 conversas no atendimento.", { conversations: 4 }),
          ),
    );
    render(
      <ToastProvider>
        <ClientsBoard />
      </ToastProvider>,
    );
    // PET-90: a lista é de pets com "Abrir" por linha; o detalhe abre pelo botão da linha.
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Ana Tutora" }));
    fireEvent.click(await screen.findByRole("button", { name: /Apagar/ }));
    // Ao abrir a confirmação a contagem vem da API e a tela mostra o que some junto.
    expect(await screen.findByText(/4 conversas .* somem junto/)).toBeTruthy();
    expect(clientsApiCount).toHaveBeenCalledWith("cl1");
    fireEvent.click(screen.getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(clientsApiRemove).toHaveBeenLastCalledWith("cl1", true));
  });
});
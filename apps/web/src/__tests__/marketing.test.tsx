import {
  DEFAULT_MARKETING_CONSENT,
  type MarketingList,
  type MarketingPost,
  type Me,
  type UserRole,
  can,
} from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let me: Me;
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me,
    ready: true,
    restore: () => Promise.resolve(true),
    reload: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    can: (action: Parameters<typeof can>[1]) => can(me.user.role, action),
  }),
}));

const list = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  render: vi.fn(),
  exportPost: vi.fn(),
  markPublished: vi.fn(),
  schedule: vi.fn(),
}));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  marketingApi: { ...list },
}));

import { MarketingBoard } from "@/components/app/MarketingBoard";
import { ToastProvider } from "@/lib/toast";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// jsdom não tem <dialog>.showModal: stub que marca o diálogo como aberto.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

const post = (extra: Partial<MarketingPost> = {}): MarketingPost => ({
  id: "p1",
  type: "aviso",
  typeLabel: "Aviso",
  status: "rascunho",
  headline: "Aviso de férias",
  text: "Fechamos de 20 a 27/01",
  caption: "Férias da creche",
  consentNote: DEFAULT_MARKETING_CONSENT,
  photoUrl: null,
  artUrl: null,
  previewToken: "token-1",
  scheduledAt: null,
  publishedAt: null,
  updatedAt: "2026-12-16T12:00:00.000Z",
  ...extra,
});

const as = (role: UserRole) => {
  me = {
    user: { id: "u1", name: "Ana", email: "a@exemplo.com", role },
    shop: {
      id: "s1",
      name: "Creche CTD",
      isDemo: false,
      businessTypes: ["creche"],
      plan: "pro",
      trialEndsAt: null,
      opensAt: "08:00",
      closesAt: "19:00",
      slug: "ctd",
      bookingEnabled: false,
      bookingNoticeHours: 2,
      cancelNoticeHours: 4,
      bookingWindowDays: 30,
      transportPickupStart: "07:00",
      transportPickupEnd: "08:00",
      transportReturnStart: "15:00",
      transportReturnEnd: "17:00",
      transportMinutesPerStop: 8,
      transportWarnStops: 2,
      transportLateMinutes: 15,
      transportOrderRoles: ["dono", "gerente", "motorista"],
      transportEmailWithoutPush: true,
      transportGoEarly: true,
      logoUrl: null,
      coverUrl: null,
      brandColor: null,
      brandBarColor: null,
      brandAccentColor: null,
    },
  };
};

const renderBoard = () => render(<ToastProvider><MarketingBoard /></ToastProvider>);

const empty: MarketingList = { posts: [], scheduled: [], readyCount: 0 };

describe("tela Marketing do painel", () => {
  it("lista os posts com o status e o botão de exportar", async () => {
    list.list.mockResolvedValue({ posts: [post()], scheduled: [], readyCount: 0 } satisfies MarketingList);
    as("dono");
    renderBoard();
    expect(await screen.findByText("Aviso de férias")).toBeTruthy();
    expect(screen.getByText(/Rascunho/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Exportar/ })).toBeTruthy();
  });

  it("mostra a fila de agendados com a hora", async () => {
    list.list.mockResolvedValue({
      posts: [post({ status: "agendado", scheduledAt: "2026-12-20T12:00:00.000Z" })],
      scheduled: ["p1"],
      readyCount: 0,
    } satisfies MarketingList);
    as("dono");
    renderBoard();
    expect(await screen.findByText("Fila de agendados")).toBeTruthy();
    expect(screen.getByText(/Na fila/)).toBeTruthy();
  });

  it("avisa quantos estão prontos para publicar", async () => {
    list.list.mockResolvedValue({ posts: [post({ status: "pronto" })], scheduled: [], readyCount: 2 } satisfies MarketingList);
    as("dono");
    renderBoard();
    expect(await screen.findByText(/prontos para publicar/)).toBeTruthy();
    expect(screen.getByText(/prontos para publicar/).textContent).toContain("2");
  });

  it("atendente não vê o botão de agendar nem de marcar como publicado", async () => {
    list.list.mockResolvedValue({ posts: [post()], scheduled: [], readyCount: 0 } satisfies MarketingList);
    as("atendente");
    renderBoard();
    await screen.findByRole("button", { name: /Exportar/ });
    // Abrir o post: o atendente vê preview e exportação, mas não o formulário de agendar.
    fireEvent.click(screen.getByRole("button", { name: /Abrir/ }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Agendar" })).toBeNull();
    // O diálogo tem o próprio botão de exportar (além do da lista).
    expect(screen.getAllByRole("button", { name: /Exportar/ }).length).toBeGreaterThanOrEqual(2);
  });

  it("dono vê o agendar no preview do post", async () => {
    list.list.mockResolvedValue({ posts: [post()], scheduled: [], readyCount: 0 } satisfies MarketingList);
    as("dono");
    renderBoard();
    fireEvent.click(await screen.findByRole("button", { name: /Abrir/ }));
    expect(await screen.findByRole("heading", { name: "Agendar" })).toBeTruthy();
    expect(
      (screen.getByLabelText(/Lembrete de consentimento/) as HTMLInputElement).value,
    ).toBe(DEFAULT_MARKETING_CONSENT);
  });

  it("monta um post pelo modelo do tipo escolhido", async () => {
    list.create.mockResolvedValue(post({ type: "momento", typeLabel: "Momento da creche" }));
    list.list.mockResolvedValue(empty);
    as("dono");
    renderBoard();
    fireEvent.click(await screen.findByRole("button", { name: /Montar post/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Momento da creche" }));
    fireEvent.click(screen.getByRole("button", { name: "Montar post" }));
    await waitFor(() => expect(list.create).toHaveBeenCalledWith({ type: "momento" }));
  });

  it("exportar baixa a imagem e copia a legenda", async () => {
    list.exportPost.mockResolvedValue({ image: new Blob(["x"], { type: "image/png" }), caption: "Férias da creche" });
    list.list.mockResolvedValue({ posts: [post()], scheduled: [], readyCount: 0 } satisfies MarketingList);
    as("dono");
    const click = vi.fn();
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(globalThis, "URL", { value: { ...URL, createObjectURL, revokeObjectURL }, writable: true, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, writable: true, configurable: true });
    HTMLAnchorElement.prototype.click = click;
    renderBoard();
    fireEvent.click(await screen.findByRole("button", { name: /Exportar/ }));
    await waitFor(() => expect(list.exportPost).toHaveBeenCalledWith("p1"));
    expect(createObjectURL).toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith("Férias da creche");
    expect(click).toHaveBeenCalled();
  });
});
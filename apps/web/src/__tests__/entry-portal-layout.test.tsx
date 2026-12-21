import type { PublicShop } from "@petsystem/contracts";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let businessTypes: PublicShop["businessTypes"] = ["creche"];
let brandColor: string | null = null;
const shop = () =>
  ({
    name: "Creche Teste",
    businessTypes,
    brandColor,
    logoUrl: null,
    coverUrl: null,
    isDemo: false,
    cancelNoticeHours: 2,
    bookingWindowDays: 7,
    services: [],
  }) as unknown as PublicShop;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("loja=teste&t=abc"),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: null, start: vi.fn(), restore: vi.fn(async () => false) }),
}));
vi.mock("@/lib/api", () => ({
  authApi: {
    invitePreview: vi.fn(async () => ({ shopName: "Qualquer Loja", role: "atendente" })),
    login: vi.fn(),
    signup: vi.fn(),
    demo: vi.fn(),
    acceptInvite: vi.fn(),
  },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/tutor", () => ({
  publicApi: { shop: vi.fn(async () => shop()), slots: vi.fn(), requestCode: vi.fn(), verify: vi.fn(), demo: vi.fn() },
  tutorApi: { me: vi.fn(), book: vi.fn() },
  tutorToken: { get: () => null, set: vi.fn(), clear: vi.fn() },
  lastShop: { get: () => null, set: vi.fn() },
}));

import EntrarPage from "@/app/entrar/page";
import ConvitePage from "@/app/convite/page";
import AgendarPage from "@/app/agendar/page";
import PortalPage from "@/app/portal/page";

afterEach(() => {
  cleanup();
  businessTypes = ["creche"];
  brandColor = null;
  document.documentElement.removeAttribute("style");
});
const root = () => document.documentElement.style;

describe("/entrar e /convite: visual novo sempre", () => {
  it("/entrar usa o visual da creche e o tema da CTD, sem conhecer a loja", () => {
    const { container } = render(<EntrarPage />);
    expect(container.querySelector("main.auth.creche")).not.toBeNull();
    expect(root().getPropertyValue("--brand")).toBe("#c9a227");
    expect(root().getPropertyValue("--theme-dark")).toBe("#111111");
  });

  it("/convite usa o visual da creche, mesmo de uma loja que não é creche", async () => {
    const { container } = render(<ConvitePage />);
    expect(await screen.findByRole("heading", { name: "Entrar na equipe" })).toBeTruthy();
    expect(container.querySelector("main.auth.creche")).not.toBeNull();
    // O tema entra por efeito da página, que o React roda depois do commit: espera o valor chegar.
    await waitFor(() => expect(root().getPropertyValue("--brand")).toBe("#c9a227"));
  });

  it("ao sair da tela o tema é desfeito", () => {
    const { unmount } = render(<EntrarPage />);
    unmount();
    expect(root().getPropertyValue("--brand")).toBe("");
  });
});

describe.each([
  ["/agendar", AgendarPage, "Agende online em Creche Teste"],
  ["/portal", PortalPage, "Sua área em Creche Teste"],
] as const)("%s: visual por tipo de negócio da loja", (_nome, Page, title) => {
  it("loja com creche usa o visual novo e o tema", async () => {
    businessTypes = ["petshop", "creche"];
    const { container } = render(<Page />);
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(container.querySelector(".portal.creche")).not.toBeNull();
    // O tema entra por efeito da página (o dado da loja chega depois): espera o valor chegar.
    await waitFor(() => expect(root().getPropertyValue("--brand")).toBe("#c9a227"));
  });

  it.each([["petshop"], ["clinica"]] as const)("loja só de %s fica como hoje", async (tipo) => {
    businessTypes = [tipo];
    const { container } = render(<Page />);
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(container.querySelector(".portal")).not.toBeNull();
    expect(container.querySelector(".portal.creche")).toBeNull();
    expect(root().getPropertyValue("--brand")).toBe("");
  });

  it("outra creche troca a cor sem mexer na tela", async () => {
    brandColor = "#2563eb";
    render(<Page />);
    await waitFor(() => expect(root().getPropertyValue("--brand")).toBe("#2563eb"));
    expect(root().getPropertyValue("--on-brand")).toBe("#ffffff");
  });
});

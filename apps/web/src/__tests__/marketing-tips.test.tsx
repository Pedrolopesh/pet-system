import { type Me, type MarketingTips, can } from "@petsystem/contracts";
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

const api = vi.hoisted(() => ({
  tips: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  marketingApi: { ...api },
}));

import MarketingPage from "@/app/app/marketing/page";
import { menuFor } from "@/lib/menu";
import { ToastProvider } from "@/lib/toast";

const tips = (extra: Partial<MarketingTips> = {}): MarketingTips => ({
  segment: "creche",
  segments: ["creche", "hotel"],
  current: { title: "Apresente a equipe", text: "Poste uma foto de cada cuidador.", week: 2 },
  previous: [{ title: "Um dia na creche", text: "Grave um vídeo curto." }],
  total: 9,
  links: { instagram: "https://www.instagram.com", adsManager: "https://www.facebook.com/ads/manager" },
  ...extra,
});

const meAs = (role: "dono" | "gerente" | "atendente"): Me =>
  ({ user: { id: "u1", name: "Ana", role }, shop: { name: "Creche CTD", businessTypes: ["creche"] } }) as unknown as Me;

beforeEach(() => {
  api.list.mockResolvedValue({ posts: [], scheduled: [], readyCount: 0 });
  api.tips.mockResolvedValue(tips());
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPage = () =>
  render(
    <ToastProvider>
      <MarketingPage />
    </ToastProvider>,
  );

describe("aba Marketing: dicas (PET-17)", () => {
  it("atendente não vê a aba no menu e a página não chama a rota de dicas", () => {
    me = meAs("atendente");
    const can_ = (a: Parameters<typeof can>[1]) => can("atendente", a);
    for (const types of [["creche"], ["petshop"]]) {
      const m = menuFor(types, can_);
      const hrefs = [...m.top, ...m.groups.flatMap((g) => g.items)].map((i) => i.href);
      expect(hrefs).not.toContain("/app/marketing/");
    }
    renderPage();
    expect(screen.getByText("Marketing é com o dono e o gerente")).toBeTruthy();
    expect(api.tips).not.toHaveBeenCalled();
  });

  it("dono e gerente veem a aba no menu", () => {
    for (const role of ["dono", "gerente"] as const) {
      const m = menuFor(["creche"], (a) => can(role, a), { marketing: true });
      const hrefs = m.groups.flatMap((g) => g.items).map((i) => i.href);
      expect(hrefs).toContain("/app/marketing/");
    }
  });

  it("mostra a dica da semana, os dois botões em nova aba e as dicas anteriores", async () => {
    me = meAs("dono");
    renderPage();
    await waitFor(() => expect(screen.getByText("Apresente a equipe")).toBeTruthy());
    expect(screen.getByText("Dica da semana")).toBeTruthy();
    expect(screen.getByText("2 de 9")).toBeTruthy();

    const insta = screen.getByRole("link", { name: /Abrir o Instagram/ });
    expect(insta.getAttribute("href")).toBe("https://www.instagram.com");
    expect(insta.getAttribute("target")).toBe("_blank");
    expect(insta.getAttribute("rel")).toContain("noopener");

    const ads = screen.getByRole("link", { name: /Abrir o Gerenciador de Anúncios/ });
    expect(ads.getAttribute("href")).toBe("https://www.facebook.com/ads/manager");
    expect(ads.getAttribute("target")).toBe("_blank");

    expect(screen.getByText("Dicas anteriores (1)")).toBeTruthy();
    expect(screen.getByText("Um dia na creche")).toBeTruthy();
  });

  it("creche troca entre creche e hotel", async () => {
    me = meAs("gerente");
    renderPage();
    await waitFor(() => expect(screen.getByText("Apresente a equipe")).toBeTruthy());
    api.tips.mockResolvedValue(
      tips({ segment: "hotel", current: { title: "Tour pelas acomodações", text: "Grave um vídeo.", week: 2 } }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Hotel" }));
    await waitFor(() => expect(screen.getByText("Tour pelas acomodações")).toBeTruthy());
    expect(api.tips).toHaveBeenLastCalledWith("hotel");
  });
});

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => params, useRouter: () => ({ push: vi.fn() }) }));

const shop = vi.fn((slug: string) => Promise.resolve({ name: `Creche ${slug}`, isDemo: false, cancelNoticeHours: 24 }));
const me = vi.fn(() =>
  Promise.resolve({ client: { name: "Ana Souza" }, pets: [{ id: "1", name: "Bidu", species: "cao", breed: "", vaccines: [] }], upcoming: [], past: [], notices: [] }),
);
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  publicApi: { shop: (s: string) => shop(s) },
  tutorApi: { me: () => me() },
}));

import { TutorArea } from "@/components/portal/TutorArea";
import { ToastProvider } from "@/lib/toast";

const mount = () =>
  render(
    <ToastProvider>
      <TutorArea />
    </ToastProvider>,
  );
const prompt = () => new Event("beforeinstallprompt", { cancelable: true });

beforeEach(() => {
  localStorage.clear();
  shop.mockClear();
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe("portal do tutor (PWA)", () => {
  it("guarda a loja aberta com ?loja e a reutiliza em /portal/ sem ?loja", async () => {
    params = new URLSearchParams("loja=Dog-Feliz");
    mount();
    await screen.findByText(/Sua área em Creche dog-feliz/);
    expect(localStorage.getItem("ps.portal.lastShop")).toBe("dog-feliz");
    cleanup();
    shop.mockClear();
    params = new URLSearchParams();
    mount();
    await screen.findByText(/Sua área em Creche dog-feliz/);
    expect(shop).toHaveBeenCalledWith("dog-feliz");
  });

  it("sem ?loja e sem loja guardada mostra 'Endereço sem creche'", async () => {
    params = new URLSearchParams();
    mount();
    await screen.findByText("Endereço sem creche");
  });

  it("na tela de login não há convite de instalação", async () => {
    params = new URLSearchParams("loja=dog-feliz");
    mount();
    await screen.findByText(/Sua área em/);
    act(() => void window.dispatchEvent(prompt()));
    expect(screen.queryByText("Instalar aplicativo")).toBeNull();
  });

  it("com o tutor logado o convite aparece quando o navegador oferece instalar", async () => {
    params = new URLSearchParams("loja=dog-feliz");
    localStorage.setItem("petsystem.tutor.dog-feliz", "tok");
    mount();
    await screen.findByText(/Olá, Ana/);
    // O ouvinte do convite pode entrar depois da saudação (CI mais lento): o navegador reenvia, o teste também.
    await waitFor(
      () => {
        act(() => void window.dispatchEvent(prompt()));
        expect(screen.getByRole("button", { name: "Instalar aplicativo" })).toBeTruthy();
      },
      { timeout: 3000 },
    );
  });
});

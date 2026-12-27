import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("loja=ctd"), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  publicApi: {
    shop: () => Promise.resolve({ name: "Patas & Cia", isDemo: false, cancelNoticeHours: 24, businessTypes: ["creche"] }),
  },
  tutorApi: {
    me: () =>
      Promise.resolve({
        client: { name: "Marina Alves" },
        pets: [{ id: "1", name: "Luna", species: "gato", breed: "", vaccines: [] }],
        upcoming: [],
        past: [],
        notices: [{ id: "n", text: "Natal: creche fechada", sentAt: "2026-12-20T12:00:00Z", author: "Diego", day: null }],
      }),
  },
}));

import { TutorArea } from "@/components/portal/TutorArea";
import { ToastProvider } from "@/lib/toast";

afterEach(cleanup);

describe("PET-151 · Portal do tutor (ESTILO-A3 · 05)", () => {
  it("diz Oi, mostra a creche e o menu de baixo com os quatro destinos", async () => {
    localStorage.setItem("petsystem.tutor.ctd", "tok");
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    render(
      <ToastProvider>
        <TutorArea />
      </ToastProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Oi, Marina" })).toBeTruthy();
    const menu = screen.getByRole("navigation", { name: "Portal do tutor" });
    for (const l of ["Hoje", "Reservar", "Mensagens", "Meus pets"]) expect(menu.textContent).toContain(l);
    fireEvent.click(screen.getByRole("button", { name: /Meus pets/ }));
    expect(screen.getByRole("button", { name: /Meus pets/ }).getAttribute("aria-current")).toBe("page");
  });
});

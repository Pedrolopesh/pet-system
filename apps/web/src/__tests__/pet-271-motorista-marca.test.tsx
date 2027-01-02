import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loja = vi.hoisted(() => ({ shop: vi.fn() }));
vi.mock("@/lib/loja", () => ({ useLoja: () => ({ slug: "ctd" }) }));
vi.mock("@/lib/tutor", () => ({ publicApi: { shop: loja.shop } }));
vi.mock("@/lib/brand", () => ({ useBrandTheme: () => undefined }));
vi.mock("@/lib/motorista", async (orig) => ({
  ...(await orig<typeof import("@/lib/motorista")>()),
  driverApi: { verify: vi.fn(), today: vi.fn() },
}));

import { MotoristaEntrar } from "@/components/motorista/MotoristaEntrar";

const NOME = "CTD - Centro de Treinamento Canino";

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "#t=11987654321&n=Wesley%20Pinto";
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-271 · entrada do motorista", () => {
  it("sem logo próprio mostra as iniciais da loja e nenhuma imagem", async () => {
    loja.shop.mockResolvedValue({ name: NOME, businessTypes: ["creche"], logoUrl: null });
    const { container } = render(<MotoristaEntrar />);
    await waitFor(() => expect(container.querySelector(".motorista-marca")!.textContent).toBe("CC"));
    expect(container.querySelector(".motorista-top img")).toBeNull();
    expect(container.innerHTML).not.toContain("ctd-logo.png");
    expect(screen.getAllByText(NOME).length).toBeGreaterThan(0);
  });

  it("com logo próprio mostra o logo e, se falhar, as iniciais", async () => {
    loja.shop.mockResolvedValue({ name: NOME, businessTypes: ["creche"], logoUrl: "https://img.exemplo.com/l.webp" });
    const { container } = render(<MotoristaEntrar />);
    const img = await waitFor(() => {
      const el = container.querySelector<HTMLImageElement>(".motorista-top img");
      if (!el) throw new Error("sem logo");
      return el;
    });
    expect(img.src).toBe("https://img.exemplo.com/l.webp");
    fireEvent.error(img);
    expect(container.querySelector(".motorista-marca")!.textContent).toBe("CC");
  });
});

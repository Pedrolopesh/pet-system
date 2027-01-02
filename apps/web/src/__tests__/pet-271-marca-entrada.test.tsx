import type { PublicShopEntry } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/ctd/entrar/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

import { Marca } from "@/components/auth/AuthShell";

afterEach(cleanup);

const loja = (over: Partial<PublicShopEntry>) =>
  ({ name: "CTD - Centro de Treinamento Canino", slug: "ctd", businessTypes: ["creche"], logoUrl: null, ...over }) as PublicShopEntry;

describe("PET-271 · Marca da entrada", () => {
  it("sem logo próprio mostra as iniciais e nenhuma imagem", () => {
    const { container } = render(<Marca shop={loja({})} light={false} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".auth-marca-mark")!.textContent).toBe("CC");
    expect(container.querySelector("strong")!.textContent).toBe("CTD - Centro de Treinamento Canino");
    expect(container.innerHTML).not.toContain("ctd-logo.png");
  });

  it("sem logo, iniciais e nome ficam visíveis para a acessibilidade (PET-282)", () => {
    const { container } = render(<Marca shop={loja({})} light={false} />);
    expect(container.querySelector("[aria-hidden]")).toBeNull();
    expect(screen.getByText("CC")).toBeTruthy();
    expect(screen.getByText("CTD - Centro de Treinamento Canino")).toBeTruthy();
  });

  it("com logo próprio mostra o logo da loja e, se falhar, as iniciais", () => {
    const { container } = render(<Marca shop={loja({ logoUrl: "https://img.exemplo.com/l.webp" })} light={false} />);
    expect(container.querySelector<HTMLImageElement>("img")!.src).toBe("https://img.exemplo.com/l.webp");
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector(".auth-marca-mark")!.textContent).toBe("CC");
  });
});

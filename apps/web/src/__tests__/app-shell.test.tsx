import type { Shop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
vi.mock("next/navigation", () => ({ usePathname: () => "/app/", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, plan: "pago", trialEndsAt: null, businessTypes: types, logoUrl: null, coverUrl: null, brandColor: null },
    },
    ready: true,
    restore: vi.fn(),
    logout: vi.fn(),
    can: () => true,
  }),
}));

import { AppShell } from "@/components/app/AppShell";

afterEach(cleanup);

describe("menu lateral", () => {
  it("creche: abre no tema da CTD com o menu aprovado e 'em breve' sem função", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).not.toBeNull();
    const nav = within(container.querySelector("nav")!);
    for (const l of ["Painel", "Calendário", "Avisos", "Serviços e preços", "Pacotes e transporte", "Vagas por dia", "Vacinas", "Financeiro", "Marca da creche", "Permissões"]) {
      expect(nav.getByText(l)).toBeTruthy();
    }
    expect(nav.getAllByText("em breve")).toHaveLength(9);
    const financeiro = nav.getByText("Financeiro").closest("button")!;
    fireEvent.click(financeiro); // clicável e sem função: nada quebra
    expect(financeiro.getAttribute("type")).toBe("button");
    const outras = within(nav.getByRole("group", { name: "Outras áreas" }));
    for (const l of ["Vender", "Clientes e pets", "Equipe", "Configurações"]) expect(outras.getByText(l)).toBeTruthy();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("#c9a227");
  });

  it("pet shop: menu e visual de sempre", () => {
    types = ["petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).toBeNull();
    expect(container.querySelectorAll("nav a.item")).toHaveLength(10);
    expect(container.querySelector("nav .soon")).toBeNull();
    expect(screen.queryByText("Outras áreas")).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("");
  });
});

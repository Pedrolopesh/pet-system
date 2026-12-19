import type { Shop } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
let path = "/app/";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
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

afterEach(() => {
  cleanup();
  path = "/app/";
});

describe("menu lateral", () => {
  it("creche: só itens que funcionam, no topo e em grupos que abrem e fecham", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).not.toBeNull();
    const nav = within(container.querySelector("nav")!);
    // topo: no máximo 7 itens visíveis com todos os grupos fechados
    expect(nav.getByRole("link", { name: "Painel" })).toBeTruthy();
    expect(nav.getByRole("link", { name: "Agenda" })).toBeTruthy();
    expect(nav.getByRole("link", { name: "Clientes e pets" })).toBeTruthy();
    // Vender, Clínica e as pílulas "em breve" saíram do menu
    for (const l of ["Vender", "Clínica", "em breve", "Serviços e preços", "Pacotes", "Vagas", "Vacinas", "Marca", "Permissões"]) {
      expect(nav.queryByText(new RegExp(l))).toBeNull();
    }
    // grupos presentes e fechados por padrão
    const creche = nav.getByRole("group", { name: "Creche" });
    const gestao = nav.getByRole("group", { name: "Gestão" });
    expect(within(creche).queryByText("Diário")).toBeNull();
    expect(within(gestao).queryByText("Equipe")).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("#c9a227");
  });

  it("creche: o grupo abre pelo título e fecha de novo, um por vez", () => {
    types = ["creche"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector("nav")!);
    const toggle = within(nav.getByRole("group", { name: "Creche" })).getByRole("button", { name: /Creche/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(nav.getByRole("link", { name: /Diário/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /Vendas/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /Produtos e serviços/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /Relatórios/ })).toBeTruthy();
    // abrir Gestão fecha o Creche: no máximo 7 itens visíveis (3 do topo + 2)
    const outro = within(nav.getByRole("group", { name: "Gestão" })).getByRole("button", { name: /Gestão/ });
    fireEvent.click(outro);
    expect(nav.queryByRole("link", { name: /Diário/ })).toBeNull();
    expect(nav.getByRole("link", { name: /Equipe/ })).toBeTruthy();
    fireEvent.click(outro);
    expect(nav.queryByRole("link", { name: /Equipe/ })).toBeNull();
  });

  it("creche: o grupo da área atual fica aberto", () => {
    types = ["creche"];
    path = "/app/equipe/";
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector("nav")!);
    expect(nav.getByRole("link", { name: /Equipe/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /Agenda/ })).toBeTruthy(); // o topo continua visível
    expect(nav.queryByRole("link", { name: /Diário/ })).toBeNull(); // o outro grupo fica fechado
  });

  it("pet shop: menu e visual de sempre", () => {
    types = ["petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).toBeNull();
    // 10 de sempre + Atendimento (PET-14), que quem gerencia a loja também tem.
    expect(container.querySelectorAll("nav a.item")).toHaveLength(11);
    expect(container.querySelector("nav button.nav-title")).toBeNull();
    expect(screen.queryByText("Outras áreas")).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("");
  });

  it("no drawer do celular, todo item do menu tem área de toque de pelo menos 40 px", () => {
    // no jsdom o import.meta.url não é file://, então lemos do cwd do projeto (apps/web)
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // regra dentro da media do drawer (960 px) com min-height de 40 px para os itens e os grupos
    expect(css).toMatch(/@media \(max-width: 960px\) \{\s*\.shell nav \.item,\s*\.shell button\.nav-title \{\s*min-height: 40px;\s*\}/);
  });
});

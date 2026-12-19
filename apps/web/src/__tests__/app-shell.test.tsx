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
    expect(container.querySelectorAll("nav a.item")).toHaveLength(10);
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

describe("correção de UX desktop/notebook (PET-65)", () => {
  it("em /app/relatorios/ a casca marca reports-route; nas outras rotas não", () => {
    types = ["creche"];
    path = "/app/relatorios/";
    const a = render(<AppShell>conteúdo</AppShell>);
    expect(a.container.querySelector(".shell.reports-route")).not.toBeNull();
    a.unmount();
    path = "/app/";
    const b = render(<AppShell>conteúdo</AppShell>);
    expect(b.container.querySelector(".shell.reports-route")).toBeNull();
  });

  it("rótulos do menu e do cabeçalho ficam em uma linha (bloco da loja com texto real)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /\.item span,\s*\.creche-brand strong,\s*\.creche-brand small,\s*\.topbar h1 \{[^}]*white-space: nowrap;/,
    );
  });

  it("à 1024 px o formulário de novo aviso empilha e o placeholder aparece inteiro", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /@media \(max-width: 1100px\) \{\s*\.dash \.add-note \{\s*grid-template-columns: 1fr auto;\s*\}\s*\.dash \.add-note \.input \{\s*grid-column: 1 \/ -1;/,
    );
  });

  it("em /app/relatorios/ todo alvo de clique tem pelo menos 40 px de altura", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /\.shell\.reports-route button\.nav-title,\s*\.shell\.reports-route \.topbar \.btn,\s*\.shell\.reports-route \.topbar a\.badge,\s*\.reports \.toolbar \.btn,\s*\.reports \.toolbar \.chip \{\s*min-height: 40px;/,
    );
    expect(css).toMatch(/\.shell\.reports-route \.icon-btn \{\s*width: 40px;\s*height: 40px;/);
  });

  it("o valor do KPI fica em uma linha (nowrap no stat-value)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/components.css"), "utf8");
    expect(css).toMatch(/\.stat-value \{[^}]*white-space: nowrap;/);
  });
});

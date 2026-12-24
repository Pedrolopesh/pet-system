import type { Shop } from "@petsystem/contracts";
import { existsSync, readFileSync } from "node:fs";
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
      shop: {
        name: "CTD",
        isDemo: false,
        plan: "pago",
        trialEndsAt: null,
        businessTypes: types,
        logoUrl: null,
        coverUrl: null,
        brandColor: null,
      },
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
  window.localStorage.clear();
  path = "/app/";
});

describe("menu lateral", () => {
  // PET-94 (revisão de experiência): cinco itens diretos; Equipe e Produtos e serviços vão para o grupo.
  const A_VISTA = ["Painel"];

  it("creche: quatro itens à vista e o resto em grupos fechados (PET-94)", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).not.toBeNull();
    const nav = within(container.querySelector("nav")!);
    for (const l of A_VISTA) expect(nav.getByRole("link", { name: l })).toBeTruthy();
    // no máximo 7 linhas à vista com todos os grupos fechados (4 links + 3 títulos de grupo)
    expect(nav.getAllByRole("link")).toHaveLength(1);
    // Vender, Clínica e as pílulas "em breve" saíram do menu
    for (const l of [
      "Vender",
      "Clínica",
      "em breve",
      "Serviços e preços",
      "Pacotes",
      "Vagas",
      "Vacinas",
      "Marca",
      "Permissões",
    ]) {
      expect(nav.queryByText(new RegExp(l))).toBeNull();
    }
    // Configurações fica no grupo Gestão, fechado por padrão
    const admin = nav.getByRole("group", { name: "Gestão" });
    expect(within(admin).queryByText("Configurações")).toBeNull();
    expect(nav.getByRole("group", { name: "Comunicação" })).toBeTruthy();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("#c9a227");
  });

  it("nenhum item de menu tem pílula", () => {
    types = ["creche"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = container.querySelector("nav")!;
    expect(nav.querySelectorAll("a.item .badge, a.item .pill, a.item em, a.item small")).toHaveLength(0);
    expect(nav.textContent).not.toMatch(/em breve/);
  });

  it("creche: o grupo abre pelo título e fecha de novo, um por vez", () => {
    types = ["creche"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector("nav")!);
    const toggle = within(nav.getByRole("group", { name: "Gestão" })).getByRole("button", {
      name: /Gestão/,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(nav.getByRole("link", { name: /Configurações/ })).toBeTruthy();
    // abrir o outro grupo fecha este
    const outro = within(nav.getByRole("group", { name: "Comunicação" })).getByRole("button", { name: /Comunicação/ });
    fireEvent.click(outro);
    expect(nav.queryByRole("link", { name: /Configurações/ })).toBeNull();
    expect(nav.getByRole("link", { name: /Atendimento/ })).toBeTruthy();
    fireEvent.click(outro);
    expect(nav.queryByRole("link", { name: /Atendimento/ })).toBeNull();
  });

  it("creche: em Vendas e Vender o menu marca o Financeiro", () => {
    types = ["creche"];
    for (const p of ["/app/vendas/", "/app/vender/"]) {
      path = p;
      const { container, unmount } = render(<AppShell>conteúdo</AppShell>);
      expect(container.querySelector("nav a.active")?.textContent).toBe("Financeiro");
      unmount();
    }
  });

  it("creche: o grupo da área atual fica sempre aberto", () => {
    types = ["creche"];
    path = "/app/configuracoes/";
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector("nav")!);
    expect(nav.getByRole("link", { name: /Configurações/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /Painel/ })).toBeTruthy(); // o topo continua visível
    expect(nav.queryByRole("link", { name: /Diário/ })).toBeNull(); // o outro grupo fica fechado
    // trocar de tela abre o grupo da nova área
    path = "/app/diario/";
    const { container: outroContainer } = render(<AppShell>conteúdo</AppShell>);
    const outroNav = within(outroContainer.querySelector("nav")!);
    expect(outroNav.getByRole("link", { name: /Diário/ })).toBeTruthy();
    expect(outroNav.queryByRole("link", { name: /Configurações/ })).toBeNull();
  });

  it("creche: o grupo aberto e o fechado sobrevivem ao recarregamento (PET-54)", () => {
    types = ["creche"];
    const first = render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(within(first.container.querySelector("nav")!).getByRole("button", { name: /Gestão/ }));
    first.unmount();
    const second = render(<AppShell>conteúdo</AppShell>);
    const nav = within(second.container.querySelector("nav")!);
    expect(nav.getByRole("link", { name: /Configurações/ })).toBeTruthy();
    // fechar também fica salvo
    fireEvent.click(nav.getByRole("button", { name: /Gestão/ }));
    second.unmount();
    const third = render(<AppShell>conteúdo</AppShell>);
    expect(within(third.container.querySelector("nav")!).queryByRole("link", { name: /Configurações/ })).toBeNull();
  });

  it("pet shop: menu e visual de sempre", () => {
    types = ["petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).toBeNull();
    // sete ou menos à vista; o resto no grupo Gestão (revisão de experiência do PET-100).
    expect(container.querySelectorAll("nav a.item").length).toBeLessThanOrEqual(7);
    expect(container.querySelector("nav button.nav-title")?.textContent).toBe("Pets");
    expect(screen.queryByText("Outras áreas")).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("");
  });

  it("no drawer do celular, todo item do menu tem área de toque de pelo menos 44 px", () => {
    // no jsdom o import.meta.url não é file://, então lemos do cwd do projeto (apps/web)
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // regra dentro da media do drawer (960 px) com min-height de 44 px para os itens e os grupos
    expect(css).toMatch(
      /@media \(max-width: 960px\) \{\s*\.shell nav \.item,\s*\.shell button\.nav-title \{\s*min-height: 44px;\s*\}/,
    );
  });
});

describe("menu da creche (PET-61)", () => {
  it("no drawer de 768 e 320 px todo item tem 44 px de toque e o menu fecha sem rolagem", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // área de toque: itens e títulos de grupo, dentro da media do drawer
    expect(css).toMatch(
      /@media \(max-width: 960px\) \{\s*\.shell nav \.item,\s*\.shell button\.nav-title \{\s*min-height: 44px;\s*\}/,
    );
    // caber sem rolagem: vãos curtos no drawer da creche (9 linhas de 44 px em 320 px de largura)
    expect(css).toMatch(
      /@media \(max-width: 960px\) \{\s*\.shell\.creche \.side \{\s*gap: 14px;\s*padding: 16px 12px;\s*\}\s*\.shell\.creche nav \{\s*gap: 4px;\s*\}\s*\.shell\.creche \.nav-group \{\s*gap: 2px;\s*\}\s*\.shell\.creche button\.nav-title \{\s*margin: 0;\s*\}/,
    );
  });

  it("largura do menu cobre o maior rótulo real sem quebrar em duas linhas", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // rótulo em uma linha na largura real do menu (barra lateral 248 px, drawer 270 px)
    expect(css).toMatch(/\.shell\.creche nav \.item span \{\s*white-space: nowrap;\s*\}/);
    expect(css).toMatch(/\.item span,[^}]*white-space: nowrap;/);
    // o texto do item ocupa a linha toda: nada empurra o rótulo para uma segunda linha
    expect(css).toMatch(/\.item \{[^}]*display: flex;/);
  });

  it("as rotas que saíram do menu continuam existindo", () => {
    for (const p of ["vender", "clinica", "relatorios", "diario", "configuracoes"]) {
      expect(existsSync(join(process.cwd(), "src/app/app", p, "page.tsx"))).toBe(true);
    }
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

  it("em /app/relatorios/ todo alvo de clique tem pelo menos 44 px de altura (PET-94 subiu a meta)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /\.shell\.reports-route button\.nav-title,\s*\.shell\.reports-route \.topbar \.btn,\s*\.shell\.reports-route \.topbar a\.badge,\s*\.reports \.toolbar \.btn,\s*\.reports \.toolbar \.chip \{\s*min-height: 44px;/,
    );
    expect(css).toMatch(/\.shell\.reports-route \.icon-btn \{\s*width: 44px;\s*height: 44px;/);
  });

  it("o valor do KPI fica em uma linha (nowrap no stat-value)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/components.css"), "utf8");
    expect(css).toMatch(/\.stat-value \{[^}]*white-space: nowrap;/);
  });
});

describe("correção de UX da revisão 95ec640 (PET-82)", () => {
  it("em /app/configuracoes/ a casca marca settings-route; nas outras rotas não", () => {
    types = ["creche"];
    path = "/app/configuracoes/";
    const a = render(<AppShell>conteúdo</AppShell>);
    expect(a.container.querySelector(".shell.settings-route")).not.toBeNull();
    a.unmount();
    path = "/app/";
    const b = render(<AppShell>conteúdo</AppShell>);
    expect(b.container.querySelector(".shell.settings-route")).toBeNull();
  });

  it("nas configurações todo alvo de clique mede 44 px ou mais (PET-94 subiu a meta de 40)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /\.shell\.settings-route \.chip,\s*\.shell\.settings-route \.btn\.sm,\s*\.shell\.settings-route \.select\.sm,\s*\.shell\.settings-route \.segmented button \{\s*min-height: 44px;/,
    );
    expect(css).toMatch(/\.shell\.settings-route \.icon-btn \{\s*width: 44px;\s*height: 44px;/);
    // a linha do interruptor inteira com 44 px de altura e a caixa de seleção maior
    expect(css).toMatch(/\.shell\.settings-route \.check-row \{\s*min-height: 44px;/);
    expect(css).toMatch(/\.shell\.settings-route \.check-row input \{\s*width: 20px;\s*height: 20px;/);
  });
});

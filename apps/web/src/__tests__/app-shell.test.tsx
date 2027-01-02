import type { Shop } from "@petsystem/contracts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
let path = "/app/";
let overrides: Record<string, boolean> = {};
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
        brandBarColor: null,
        brandAccentColor: null,
        menuOverrides: overrides,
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
  overrides = {};
});

describe("menu no topo (Design A)", () => {
  const DESTINOS = ["Hoje", "Agenda", "Reservas", "Pets e tutores", "Vendas", "Mensagens", "Gestão"];

  it("creche: sete destinos no topo, com Vendas como no desenho aprovado, e o resto em Mais", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".shell.creche")).not.toBeNull();
    const nav = within(container.querySelector(".top-nav")!);
    for (const l of DESTINOS) expect(nav.getByRole("link", { name: l })).toBeTruthy();
    expect(nav.getAllByRole("link").map((a) => a.textContent)).toEqual(DESTINOS);
    expect(nav.getByRole("link", { name: "Vendas" }).getAttribute("href")).toBe("/app/vendas");
    // o menu lateral antigo saiu: o resto fica no painel Mais
    expect(container.querySelector(".side")).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("#0b6570");
  });

  it("toda rota de hoje continua alcançável pelos destinos ou pelo Mais", () => {
    types = ["creche", "petshop", "clinica"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector(".top-nav")!);
    expect(nav.getByRole("link", { name: "Hoje" }).getAttribute("href")).toBe("/app");
    expect(nav.getByRole("link", { name: "Reservas" }).getAttribute("href")).toBe("/app/reservas");
    expect(nav.getByRole("link", { name: "Pets e tutores" }).getAttribute("href")).toBe("/app/clientes");
    expect(nav.getByRole("link", { name: "Gestão" }).getAttribute("href")).toBe("/app/configuracoes");
    // Mais abre os grupos com as demais rotas
    fireEvent.click(within(container.querySelector(".bottom-nav")!).getByRole("button", { name: "Mais" }));
    const mais = within(container.querySelector(".mais-panel")!);
    fireEvent.click(mais.getByRole("button", { name: /^Reservas/ }));
    expect(mais.getByRole("link", { name: "Agenda de vagas" })).toBeTruthy();
    fireEvent.click(mais.getByRole("button", { name: /^Gestão/ }));
    expect(mais.getByRole("link", { name: "Financeiro" })).toBeTruthy();
  });

  it("celular: o Mais abre Vendas, Pets e tutores, Mensagens e Gestão, mais o Painel", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(within(container.querySelector(".bottom-nav")!).getByRole("button", { name: "Mais" }));
    const mais = within(container.querySelector(".mais-panel")!);
    for (const g of ["Vendas", "Pets e tutores", "Mensagens", "Gestão"]) expect(mais.getByRole("button", { name: new RegExp(`^${g}`) })).toBeTruthy();
    fireEvent.click(mais.getByRole("button", { name: /^Vendas/ }));
    expect(mais.getByRole("link", { name: "Vender" }).getAttribute("href")).toBe("/app/vender");
    expect(mais.getByRole("link", { name: "Vendas" }).getAttribute("href")).toBe("/app/vendas");
    fireEvent.click(mais.getByRole("button", { name: /^Pets e tutores/ }));
    expect(mais.getByRole("link", { name: "Pets e tutores" }).getAttribute("href")).toBe("/app/clientes");
    // PET-283: na creche o "/app/" é o Hoje (barra de baixo); não sobra um "Painel" no Mais.
    expect(mais.queryByRole("link", { name: "Painel" })).toBeNull();
  });

  it("PET-213: Hoje tem só Quadro do dia e Rota do dia, sem Painel; /app/ acende o Quadro do dia", () => {
    types = ["creche"];
    for (const p of ["/app/", "/app/rota/"]) {
      path = p;
      const { container, unmount } = render(<AppShell>conteúdo</AppShell>);
      const subs = within(container.querySelector(".sub-nav")!).getAllByRole("link");
      expect(subs.map((a) => a.textContent)).toEqual(["Quadro do dia", "Rota do dia"]);
      expect(subs.some((a) => a.textContent === "Painel")).toBe(false);
      const ativa = p === "/app/rota/" ? "Rota do dia" : "Quadro do dia";
      expect(container.querySelector(".sub-nav a.active")!.textContent).toBe(ativa);
      expect(container.querySelector(".brand")!.getAttribute("href")).toBe("/app");
      expect(within(container.querySelector(".top-nav")!).getByRole("link", { name: "Hoje" }).getAttribute("href")).toBe("/app");
      unmount();
    }
  });

  it("PET-213: Pets tem as subabas Pets e tutores, Vacinas e Diário, e a primeira vem ativa", () => {
    types = ["creche"];
    for (const p of ["/app/clientes/", "/app/clientes/ficha/"]) {
      path = p;
      const { container, unmount } = render(<AppShell>conteúdo</AppShell>);
      const subs = within(container.querySelector(".sub-nav")!).getAllByRole("link");
      expect(subs.map((a) => a.textContent)).toEqual(["Pets e tutores", "Vacinas", "Diário"]);
      expect(container.querySelector(".sub-nav a.active")!.textContent).toBe("Pets e tutores");
      unmount();
    }
  });

  it("nenhum controle usa o fundo lilás antigo (#f1e8f4) e o seletor ativo usa os tokens do design A", () => {
    for (const f of ["app.css", "components.css", "design.css", "creche.css"]) {
      const css = readFileSync(join(process.cwd(), "src/styles", f), "utf8");
      expect(css, f).not.toMatch(/#f1e8f4|#f3eefe/i);
    }
    const comp = readFileSync(join(process.cwd(), "src/styles/components.css"), "utf8");
    expect(comp).toMatch(/\.segmented \{[^}]*background: var\(--surface\)/);
    expect(comp).toMatch(/\.segmented button\[aria-selected="true"\] \{[^}]*background: var\(--barra\);\s*color: var\(--on-barra\)/);
  });

  it("PET-143: loja só de creche não mostra Vendas no menu nem na barra de baixo; entra Pets", () => {
    types = ["creche"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector(".top-nav")!);
    expect(nav.queryByRole("link", { name: "Vendas" })).toBeNull();
    expect(nav.getAllByRole("link").map((a) => a.textContent)).toEqual(["Hoje", "Agenda", "Reservas", "Pets e tutores", "Mensagens", "Gestão"]);
    const bottom = within(container.querySelector(".bottom-nav")!);
    expect(bottom.queryByRole("link", { name: "Vendas" })).toBeNull();
    expect(bottom.getByRole("link", { name: "Pets" }).getAttribute("href")).toBe("/app/clientes");
    fireEvent.click(bottom.getByRole("button", { name: "Mais" }));
    const mais = within(container.querySelector(".mais-panel")!);
    expect(mais.queryByRole("button", { name: /^Vendas/ })).toBeNull();
  });

  it("PET-143: ligar Vendas em Configurações faz aparecer no menu e na barra de baixo", () => {
    types = ["creche"];
    overrides = { vendas: true };
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(within(container.querySelector(".top-nav")!).getByRole("link", { name: "Vendas" }).getAttribute("href")).toBe("/app/vendas");
    // creche: a barra fixa é Hoje, Reservas e Pets; Vendas fica no Mais
    const bottom = within(container.querySelector(".bottom-nav")!);
    expect(bottom.queryByRole("link", { name: "Vendas" })).toBeNull();
    fireEvent.click(bottom.getByRole("button", { name: "Mais" }));
    expect(within(container.querySelector(".mais-panel")!).getByRole("button", { name: /^Vendas/ })).toBeTruthy();
  });

  it("PET-143: creche com só Produtos ligado não mostra Vendas na barra de baixo; entra Pets", () => {
    types = ["creche"];
    overrides = { produtos: true };
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const bottom = within(container.querySelector(".bottom-nav")!);
    expect(bottom.queryByRole("link", { name: "Vendas" })).toBeNull();
    expect(bottom.getByRole("link", { name: "Pets" })).toBeTruthy();
    const nav = within(container.querySelector(".top-nav")!);
    expect(nav.queryByRole("link", { name: "Vendas" })).toBeNull();
    expect(nav.getByRole("link", { name: "Produtos" }).getAttribute("href")).toBe("/app/produtos");
  });

  it("PET-143: pet shop que desliga Vendas e mantém Produtos também troca Vendas por Pets", () => {
    types = ["petshop"];
    overrides = { vendas: false };
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const bottom = within(container.querySelector(".bottom-nav")!);
    expect(bottom.queryByRole("link", { name: "Vendas" })).toBeNull();
    expect(bottom.getByRole("link", { name: "Pets" })).toBeTruthy();
  });

  it("PET-143: loja com creche e pet shop vê as duas coisas", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const nav = within(container.querySelector(".top-nav")!);
    expect(nav.getByRole("link", { name: "Vendas" })).toBeTruthy();
    expect(nav.getByRole("link", { name: "Reservas" })).toBeTruthy();
  });

  it("PET-143: na creche a barra de baixo tem Hoje, Reservas, Pets e Mais; Agenda e Vendas ficam no Mais", () => {
    types = ["creche", "petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const bottom = within(container.querySelector(".bottom-nav")!);
    expect(bottom.getAllByRole("link").map((a) => a.textContent)).toEqual(["Hoje", "Reservas", "Pets"]);
    expect(bottom.getByRole("link", { name: "Reservas" }).getAttribute("href")).toBe("/app/reservas");
    expect(bottom.getByRole("button", { name: "Mais" })).toBeTruthy();
    fireEvent.click(bottom.getByRole("button", { name: "Mais" }));
    const mais = within(container.querySelector(".mais-panel")!);
    expect(mais.getByRole("button", { name: /^Agenda/ })).toBeTruthy();
    expect(mais.getByRole("button", { name: /^Vendas/ })).toBeTruthy();
  });

  it("PET-143: fora da creche a barra de baixo segue Hoje, Agenda e Vendas", () => {
    types = ["petshop"];
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(within(container.querySelector(".bottom-nav")!).getAllByRole("link").map((a) => a.textContent)).toEqual(["Hoje", "Agenda", "Vendas"]);
  });

  it("PET-143: com mais de um tipo o painel e o menu dizem 'loja'; só creche diz 'creche'", () => {
    types = ["creche", "petshop", "clinica"];
    path = "/app/configuracoes/";
    const a = render(<AppShell>conteúdo</AppShell>);
    expect(a.container.querySelector(".brand-text small")!.textContent).toBe("Painel da loja");
    expect(screen.getByText("Sua loja")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Marca da loja" })).toBeTruthy();
    expect(screen.queryByText("A creche")).toBeNull();
    a.unmount();
    types = ["creche"];
    const b = render(<AppShell>conteúdo</AppShell>);
    expect(b.container.querySelector(".brand-text small")!.textContent).toBe("Painel da creche");
    expect(screen.getByText("A creche")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Marca da creche" })).toBeTruthy();
  });

  it("a barra embaixo e o menu do topo medem 44 px e o item ativo tem canto cortado", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    expect(css).toMatch(/\.bottom-nav a,\s*\.bottom-nav button \{[^}]*min-height: 56px;/);
    expect(css).toMatch(/\.top-nav a \{[^}]*min-height: 44px;/);
    expect(css).toMatch(/\.top-nav a\.active \{[^}]*clip-path: polygon\(0 0, calc\(100% - 12px\) 0, 100% 12px/);
  });
});

describe("menu da creche (PET-61)", () => {
  it("no celular o menu vira barra embaixo e o Mais abre os grupos com 44 px", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    expect(css).toMatch(/@media \(max-width: 960px\) \{[\s\S]*?\.bottom-nav \{/);
    expect(css).toMatch(/\.mais-panel \.item \{[^}]*min-height: 44px;/);
    expect(css).toMatch(/\.mais-panel \.nav-title \{[^}]*min-height: 44px;/);
  });

  it("no Mais o título do grupo tocado (hover) não vira branco sobre o fundo claro", () => {
    const design = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    const app = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // a regra antiga do menu lateral escuro existe e tem especificidade (0,2,1)...
    expect(app).toMatch(/button\.nav-title:hover \{\s*color: rgba\(255, 255, 255, 0\.8\);/);
    // ...então o Mais precisa de uma regra com "button" e o mesmo :hover, com cor escura
    expect(design).toMatch(/\.mais-panel button\.nav-title:hover[^{]*\{\s*color: var\(--ink\);/);
    // e ela vem depois de .mais-panel .nav-title, dentro do bloco do celular
    expect(design.indexOf(".mais-panel button.nav-title:hover")).toBeGreaterThan(design.indexOf(".mais-panel .nav-title {"));
  });

  it("barra de baixo e Mais ficam escondidos no computador com força para vencer `nav { display: grid }`", () => {
    const design = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    expect(design).toMatch(/\.shell \.bottom-nav,\s*\.shell \.mais-panel \{\s*display: none;/);
    expect(design).toMatch(/@media \(max-width: 960px\) \{[\s\S]*?\.shell \.bottom-nav \{[^}]*display: grid;/);
    expect(design).toMatch(/\.shell \.mais-panel \{[^}]*display: block;/);
  });

  it("alvos de 40 px: Liberar vaga é botão, o cabeçalho da sanfona e o lápis da equipe têm área própria", () => {
    const app = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    const cr = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
    expect(cr).toMatch(/\.cr-row \.btn\.sm \{ min-height: 40px; \}/);
    expect(readFileSync(join(process.cwd(), "src/components/creche/Vagas.tsx"), "utf8")).toMatch(/className="btn sm ghost" onClick=\{\(\) => setRelease\(r\.appointmentId\)\}>\s*Liberar vaga/);
    expect(app).toMatch(/\.settings \.acc-head \{[^}]*min-height: 48px;/);
    expect(app).toMatch(/\.equipe \.icon-btn,\s*\.stack-page \.icon-btn \{[^}]*min-height: 44px;\s*flex: none;/);
  });

  it("o título da página tem folga no computador e o espaço até o primeiro bloco é um só", () => {
    const app = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(app).toMatch(/@media \(min-width: 961px\) \{\s*\.shell\.creche \.content \{\s*padding-top: 28px;/);
    expect(app).toMatch(/\.page-head \{[^}]*margin-bottom: 16px;/);
  });

  it("rótulos do topo ficam em uma linha, sem quebrar", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    expect(css).toMatch(/\.top-nav a \{[^}]*white-space: nowrap;/);
    expect(css).toMatch(/\.shell \.topbar \.brand strong \{[^}]*white-space: nowrap;/);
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

  it("rótulos do menu e da marca ficam em uma linha (bloco da loja com texto real)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    expect(css).toMatch(/\.top-nav a \{[^}]*white-space: nowrap;/);
    expect(css).toMatch(/\.shell \.topbar \.brand strong \{[^}]*white-space: nowrap;/);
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

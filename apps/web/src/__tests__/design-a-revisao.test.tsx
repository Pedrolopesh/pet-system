import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Shop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
let path = "/app/";
let allowed = true;
let overrides: Record<string, boolean> = {};
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, plan: "pago", trialEndsAt: null, businessTypes: types, logoUrl: null, coverUrl: null, brandColor: null, brandBarColor: null, brandAccentColor: null, menuOverrides: overrides },
    },
    ready: true,
    restore: vi.fn(),
    logout: vi.fn(),
    can: () => allowed,
  }),
}));

import { AppShell } from "@/components/app/AppShell";
import { DogBySize, TURMAS, TurmaPlate } from "@/components/design";
import { brandVars } from "@/lib/brand";
import { visibleNav } from "@/lib/menu";
import { contrast, themeVars } from "@/lib/theme";

afterEach(() => {
  cleanup();
  path = "/app/";
  allowed = true;
  overrides = {};
});

const css = (n: string) => readFileSync(join(process.cwd(), "src/styles", n), "utf8");
const hrefs = (root: Element | null) => [...(root?.querySelectorAll("a") ?? [])].map((a) => (a.getAttribute("href") ?? "").replace(/\/?$/, "/"));

const CASOS: { tipos: Shop["businessTypes"]; pode: boolean }[] = [
  { tipos: ["creche"], pode: true },
  { tipos: ["creche"], pode: false },
  { tipos: ["creche", "petshop", "clinica"], pode: true },
  { tipos: ["petshop"], pode: true },
  { tipos: ["petshop", "clinica"], pode: false },
];

describe("alcance de todas as telas (computador e celular)", () => {
  for (const c of CASOS) {
    it(`${c.tipos.join("+")} ${c.pode ? "com" : "sem"} permissão: cada item do menu tem link no topo/abas e no Mais`, () => {
      types = c.tipos;
      allowed = c.pode;
      const itens = visibleNav(c.tipos, () => c.pode);
      expect(itens.length).toBeGreaterThan(0);
      const unicos = itens;
      // computador: link no topo, na marca (Painel) ou nas abas do destino aberto em cada tela
      for (const item of unicos) {
        path = item.href;
        const { container, unmount } = render(<AppShell>x</AppShell>);
        const desktop = [
          ...hrefs(container.querySelector(".top-nav")),
          ...hrefs(container.querySelector(".sub-nav")),
          ...hrefs(container.querySelector(".gestao-menu")),
          ...hrefs(container.querySelector(".topbar")).slice(0, 1), // a marca leva ao Painel
        ];
        // PET-159: em Reservas as abas da própria tela (Pedidos, Vagas por dia, Calendário) trazem as telas do destino
        const nasAbas = c.tipos.includes("creche") && ["/app/vagas/", "/app/pedidos/", "/app/vagas-por-dia/", "/app/calendario/"].includes(item.href);
        if (!nasAbas) expect(desktop, `computador: ${item.href}`).toContain(item.href);
        unmount();
      }
      // celular: abre o Mais e percorre todos os grupos, uma vez
      path = "/app/";
      const { container } = render(<AppShell>x</AppShell>);
      fireEvent.click(within(container.querySelector(".bottom-nav")!).getByRole("button", { name: "Mais" }));
      const vistos = new Set([...hrefs(container.querySelector(".mais-panel")), ...hrefs(container.querySelector(".bottom-nav"))]);
      for (const b of within(container.querySelector(".mais-panel")!).queryAllByRole("button")) {
        fireEvent.click(b);
        hrefs(container.querySelector(".mais-panel")).forEach((h) => vistos.add(h));
      }
      for (const item of unicos) expect(vistos.has(item.href), `celular: ${item.href}`).toBe(true);
    }, 60_000);
  }

  it("creche com Vendas ligada tem Vendas e Vender no destino Vendas, Financeiro e Relatórios em Gestão, sem Produtos; pet shop mostra Vendas e Vender", () => {
    types = ["creche"];
    overrides = { vendas: true };
    path = "/app/financeiro/";
    const a = render(<AppShell>x</AppShell>);
    expect(hrefs(a.container.querySelector(".top-nav"))).toContain("/app/vendas/");
    expect(hrefs(a.container.querySelector(".sub-nav"))).not.toContain("/app/vendas/");
    // PET-177: em Gestão os links ficam no menu lateral, não na sub-nav.
    expect(hrefs(a.container.querySelector(".gestao-menu"))).toContain("/app/relatorios/");
    expect(hrefs(a.container.querySelector(".gestao-menu"))).not.toContain("/app/produtos/");
    a.unmount();
    path = "/app/vendas/";
    const v = render(<AppShell>x</AppShell>);
    expect(hrefs(v.container.querySelector(".sub-nav"))).toEqual(["/app/vender/", "/app/vendas/"]);
    v.unmount();
    types = ["petshop"];
    path = "/app/vendas/";
    const b = render(<AppShell>x</AppShell>);
    expect(hrefs(b.container.querySelector(".top-nav"))).toContain("/app/vendas/");
    expect(hrefs(b.container.querySelector(".sub-nav"))).toContain("/app/vender/");
  });
});

describe("barra e marca própria", () => {
  it("a regra antiga que pintava a barra de cinza saiu e a barra usa --barra", () => {
    expect(css("app.css")).not.toMatch(/\.shell\.creche \.topbar \{[^}]*background/);
    expect(css("design.css")).toMatch(/\.shell \.topbar \{[^}]*background: var\(--barra\)/);
  });

  it("loja só de pet shop com cor própria troca barra, ação e destaque, com texto calculado", () => {
    const v = brandVars("#047857")!;
    expect(v["--barra"]).toBe("#047857");
    expect(v["--acao"]).toBe("#047857");
    expect(v["--destaque"]).toBe("#047857");
    for (const [fundo, texto] of [["--barra", "--on-barra"], ["--acao", "--on-acao"], ["--destaque", "--on-destaque"]] as const)
      expect(contrast(v[fundo]!, v[texto]!), fundo).toBeGreaterThanOrEqual(4.5);
  });

  it("texto sobre o destaque é calculado em qualquer marca da creche e logo, avatar e portal o usam", () => {
    for (const cor of [undefined, "#047857", "#e8c547", "#7c2d12"]) {
      const v = themeVars(["creche"], cor)!;
      expect(contrast(v["--destaque"], v["--on-destaque"]), String(cor)).toBeGreaterThanOrEqual(4.5);
    }
    const d = css("design.css");
    expect(d).toMatch(/\.topbar-user \.avatar \{[^}]*background: var\(--destaque\) !important;[^}]*color: var\(--on-destaque\)/);
    expect(d).toMatch(/\.creche-mark \{[^}]*color: var\(--on-destaque\)/);
    expect(d).toMatch(/\.portal-mark \{[^}]*color: var\(--on-destaque\)/);
  });

  it("sucesso suave é o verde do desenho, em base.css e no tema", () => {
    expect(css("base.css")).toMatch(/--ok-soft: #dcebdf;/);
    expect(themeVars(["creche"])!["--ok-soft"]).toBe("#dcebdf");
  });
});

describe("peças do desenho", () => {
  it("placa: imagem do serviço em branco sobre a cor do serviço, e cachorro com altura do porte", () => {
    const { container } = render(<TurmaPlate turma="Filhotes" count={2} />);
    const fundo = container.querySelector<HTMLElement>(".turma-plate-service")!.style.background;
    const forma = container.querySelector(".turma-plate-service circle")!.getAttribute("fill");
    expect(forma).toBe("#fff");
    expect(fundo).not.toBe("");
    expect(forma).not.toBe(fundo);
    const banho = render(<TurmaPlate turma="Banho" />).container;
    expect(banho.querySelector(".turma-plate-service ellipse")!.getAttribute("fill")).toBe("#fff");
  });

  it("cada porte tem altura diferente na placa (46 × 0,44 / 0,58 / 0,78 / 1)", () => {
    const alturas = TURMAS.map((t) => {
      const { container, unmount } = render(<TurmaPlate turma={t} />);
      const h = Number(container.querySelector("svg.dog-by-size")!.getAttribute("height"));
      unmount();
      return h;
    });
    expect(alturas).toEqual([20, 27, 36, 46]);
  });

  it("o traço não é reduzido duas vezes: a espessura é a do desenho", () => {
    const { container } = render(<DogBySize turma="Grandes" height={32} />);
    const traco = [...container.querySelectorAll("path[stroke]")].map((p) => p.getAttribute("stroke-width"));
    expect(traco).toContain("4.6");
  });
});

describe("topo sem corte entre 961 e 1440 px", () => {
  it("há ajuste para a faixa intermediária: ícones sem texto, sem nome de loja e sem nome do usuário", () => {
    const d = css("design.css");
    // rótulo visível a partir de 1024 px; só o ícone (com title) abaixo disso
    expect(d).toMatch(/@media \(min-width: 961px\) and \(max-width: 1023px\)[\s\S]*?\.top-nav \.nav-label \{[^}]*clip-path/);
    expect(d).not.toMatch(/@media \(min-width: 961px\) and \(max-width: 1439px\)[^{]*\{[\s\S]{0,80}\.nav-label/);
    // o nome da creche nunca some no notebook; só o subtítulo
    expect(d).toMatch(/@media \(min-width: 961px\) and \(max-width: 1439px\)[\s\S]*?\.brand-text small \{\s*display: none/);
    expect(d).not.toMatch(/\.brand-text \{\s*display: none/);
    expect(d).toMatch(/@media \(min-width: 961px\) and \(max-width: 1599px\)[\s\S]*?\.who-name \{\s*display: none/);
  });

  it("topo e abas ficam em uma linha e não dependem do estilo global de nav; celular só tem a barra de baixo", () => {
    const d = css("design.css");
    expect(d).toMatch(/\.shell \.top-nav \{\s*flex-direction: row;\s*flex-wrap: nowrap;/);
    expect(d).toMatch(/\.shell \.sub-nav \{\s*display: none;/);
    expect(d).toMatch(/\.shell \.sub-nav \{\s*display: flex;\s*flex-direction: row;/);
    expect(d).toMatch(/\.shell \.sub-nav a \{[^}]*min-height: 48px;/);
    // celular: topo e abas escondidos, barra de baixo com altura para ícone e rótulo mais a área segura
    expect(d).toMatch(/@media \(max-width: 960px\) \{[\s\S]*?\.shell \.top-nav \{\s*display: none;/);
    expect(d).toMatch(/\.bottom-nav \{[^}]*height: calc\(72px \+ env\(safe-area-inset-bottom/);
    expect(d).toMatch(/\.bottom-nav a,\s*\.bottom-nav button \{[^}]*min-height: 56px;/);
  });

  it("no celular, botões, chips, campos e ícones têm 44 px", () => {
    const d = css("design.css");
    expect(d).toMatch(/@media \(max-width: 960px\) \{\s*\.shell \.content \.btn,[\s\S]*?\.shell \.content \.chip,[\s\S]*?\{\s*min-height: 44px;/);
  });

  it("a entrada usa o tema: sem rosa fixo no logo", () => {
    expect(css("design.css")).toMatch(/\.logo\.light b \{\s*color: var\(--destaque\)/);
  });

  it("os destinos mantêm nome acessível quando só o ícone aparece", () => {
    types = ["creche"];
    const { container } = render(<AppShell>x</AppShell>);
    for (const a of container.querySelectorAll(".top-nav a")) {
      expect(a.getAttribute("title")).toBeTruthy();
      expect(a.textContent).toBe(a.getAttribute("title"));
    }
  });
});

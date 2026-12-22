import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Shop } from "@petsystem/contracts";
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

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar (mesmo padrão de ui.test).
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { AppShell } from "@/components/app/AppShell";

/** Largura da janela nos testes: phone = true simula <960px (drawer), false simula desktop. */
function setViewport(phone: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: phone && query.includes("(max-width: 960px)"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

const readCss = (name: string) => readFileSync(join(process.cwd(), "src/styles", name), "utf8");

afterEach(() => {
  cleanup();
  path = "/app/";
});

describe("painel sobre a tela (PET-85)", () => {
  it("no desktop o botão de menu abre o painel, ancorado à direita e de altura toda", () => {
    setViewport(false);
    const { container } = render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    const painel = screen.getByRole("dialog", { name: "Menu" });
    expect(painel.hasAttribute("open")).toBe(true);
    // a casca atrás não ganha a classe do drawer: o layout da página atrás não muda
    expect(container.querySelector(".shell.open")).toBeNull();
    const css = readCss("components.css");
    // fora do fluxo (position fixed) e ancorado à direita, de altura toda
    expect(css).toMatch(/\.overlay \{\s*position: fixed;\s*inset: 0 0 0 auto;/);
    expect(css).toMatch(/\.overlay \{[^}]*height: 100dvh;/);
  });

  it("no celular (<960px) nada muda: o botão abre o drawer de sempre e o painel fica fechado", () => {
    setViewport(true);
    const { container } = render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    expect(container.querySelector(".shell.open")).not.toBeNull();
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
  });

  it("os itens do painel são exatamente os mesmos do menu lateral (desktop e celular usam a mesma lista)", () => {
    setViewport(false);
    const { container } = render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    const painel = screen.getByRole("dialog", { name: "Menu" });
    const doLado = within(container.querySelector(".shell aside")!.querySelector("nav")!);
    const doPainel = within(painel.querySelector("nav")!);
    const rotulos = (escopo: ReturnType<typeof within>) =>
      escopo.getAllByRole("link").map((a: HTMLAnchorElement) => a.textContent);
    expect(rotulos(doPainel)).toEqual(rotulos(doLado));
  });

  it("com os grupos fechados aparecem 4 itens à vista, todos os rótulos em uma linha e sem rolagem", () => {
    setViewport(false);
    render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    const painel = screen.getByRole("dialog", { name: "Menu" });
    // a régua é a do PET-94 (revisão de experiência): 4 itens diretos + 3 títulos de grupo,
    // 44 px cada, que cabem sem rolagem de 320 px de largura em diante
    expect(within(painel).getAllByRole("link")).toHaveLength(4);
    expect(within(painel).getAllByRole("group")).toHaveLength(3);
    const css = readCss("components.css");
    // rótulo em uma linha só, sem quebrar nem cortar
    expect(css).toMatch(/\.overlay-body \.item span \{\s*white-space: nowrap;\s*\}/);
    expect(css).toMatch(/\.overlay-body button\.nav-title \{[^}]*white-space: nowrap;/);
    // área de toque de 44 px nas linhas do menu, a mesma régua do drawer (PET-71)
    expect(css).toMatch(/\.overlay-body \.item,\s*\.overlay-body button\.nav-title \{\s*min-height: 44px;\s*\}/);
    // o painel é de altura toda: as linhas cabem em qualquer tela de 320 px de largura em diante
    expect(css).toMatch(/\.overlay \{[^}]*height: 100dvh;/);
  });

  it("Esc, clique na película e o botão Fechar fecham o painel; o foco fica dentro e volta ao botão", () => {
    setViewport(false);
    render(<AppShell>conteúdo</AppShell>);
    const botao = screen.getByRole("button", { name: "Abrir menu" });
    fireEvent.click(botao);
    let painel = screen.getByRole("dialog", { name: "Menu" });
    // após abrir, o foco fica dentro do painel
    expect(painel.contains(document.activeElement)).toBe(true);
    // Esc fecha
    fireEvent(painel, new Event("cancel", { bubbles: true, cancelable: true }));
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    // o foco volta ao botão de menu
    expect(document.activeElement).toBe(botao);
    // clique na película fecha: o ::backdrop cai no próprio dialog
    fireEvent.click(botao);
    painel = screen.getByRole("dialog", { name: "Menu" });
    fireEvent.click(painel);
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    expect(document.activeElement).toBe(botao);
    // o botão Fechar fecha
    fireEvent.click(botao);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Menu" })).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    expect(document.activeElement).toBe(botao);
  });

  it("tocar em um item leva à tela correspondente e fecha o painel", () => {
    setViewport(false);
    render(<AppShell>conteúdo</AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Menu" })).getByRole("link", { name: "Agenda de vagas" }));
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
  });

  it("largura, película e cores do painel vêm dos tokens --panel-*: trocá-los muda o painel sem mexer no CSS do componente", () => {
    const base = readCss("base.css");
    const css = readCss("components.css");
    // os tokens existem e por padrão pegam os valores de marca (superfície, tinta e marca)
    expect(base).toMatch(/--panel-width: 960px;/);
    expect(base).toMatch(/--panel-scrim: rgba\(36, 27, 43, 0\.35\);/);
    expect(base).toMatch(/--panel-bg: var\(--surface\);/);
    expect(base).toMatch(/--panel-ink: var\(--ink\);/);
    // o painel lê os tokens: trocar os valores em base.css (ou no tema da creche) muda o painel
    expect(css).toMatch(/\.overlay \{[^}]*width: min\(var\(--panel-width\), 100vw\);/);
    expect(css).toMatch(/\.overlay \{[^}]*background: var\(--panel-bg\);/);
    expect(css).toMatch(/\.overlay \{[^}]*color: var\(--panel-ink\);/);
    expect(css).toMatch(/\.overlay::backdrop \{\s*background: var\(--panel-scrim\);/);
    // a película é da mesma família do Modal (rgba escuro com blur), um pouco mais leve
    expect(css).toMatch(/\.overlay::backdrop \{[^}]*backdrop-filter: blur\(3px\);/);
  });

  it("prefers-reduced-motion desliga a entrada do painel e da película", () => {
    const css = readCss("components.css");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.overlay\[open\],\s*\.overlay::backdrop \{\s*animation: none;\s*\}/,
    );
  });

  it("o botão de menu aparece nas duas larguras (antes só no celular) e o Overlay é componente novo", () => {
    const css = readCss("app.css");
    // a regra que escondia o botão acima de 960 px saiu
    expect(css).not.toMatch(/^\.menu \{\s*display: none;\s*\}/m);
    // no drawer (media de 960 px) o botão continua a mesma coisa de antes
    expect(css).toMatch(/\.menu \{\s*display: inline-grid;\s*\}/);
    // o Modal.tsx de sempre continua intacto: o painel é um componente novo
    expect(existsSync(join(process.cwd(), "src/components/Overlay.tsx"))).toBe(true);
  });
});
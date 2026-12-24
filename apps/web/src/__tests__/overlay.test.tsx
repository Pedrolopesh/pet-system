import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readCss = (name: string) => readFileSync(join(process.cwd(), "src/styles", name), "utf8");

// O botão "Abrir menu" e o menu lateral saíram com o Design A (menu no topo, ver app-shell.test).
// O painel sobre a tela (Overlay) continua como componente para as telas que o usam.
describe("painel sobre a tela (PET-85)", () => {
  it("fica fora do fluxo, ancorado à direita e de altura toda", () => {
    const css = readCss("components.css");
    expect(css).toMatch(/\.overlay \{\s*position: fixed;\s*inset: 0 0 0 auto;/);
    expect(css).toMatch(/\.overlay \{[^}]*height: 100dvh;/);
  });

  it("largura, película e cores do painel vêm dos tokens --panel-*: trocá-los muda o painel sem mexer no CSS do componente", () => {
    const base = readCss("base.css");
    const css = readCss("components.css");
    expect(base).toMatch(/--panel-width: 960px;/);
    expect(base).toMatch(/--panel-scrim: rgba\(36, 27, 43, 0\.35\);/);
    expect(base).toMatch(/--panel-bg: var\(--surface\);/);
    expect(base).toMatch(/--panel-ink: var\(--ink\);/);
    expect(css).toMatch(/\.overlay \{[^}]*width: min\(var\(--panel-width\), 100vw\);/);
    expect(css).toMatch(/\.overlay \{[^}]*background: var\(--panel-bg\);/);
    expect(css).toMatch(/\.overlay \{[^}]*color: var\(--panel-ink\);/);
    expect(css).toMatch(/\.overlay::backdrop \{\s*background: var\(--panel-scrim\);/);
    expect(css).toMatch(/\.overlay::backdrop \{[^}]*backdrop-filter: blur\(3px\);/);
  });

  it("prefers-reduced-motion desliga a entrada do painel e da película", () => {
    const css = readCss("components.css");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.overlay\[open\],\s*\.overlay::backdrop \{\s*animation: none;\s*\}/,
    );
  });

  it("o Overlay continua sendo componente próprio, separado do Modal", () => {
    expect(existsSync(join(process.cwd(), "src/components/Overlay.tsx"))).toBe(true);
  });
});

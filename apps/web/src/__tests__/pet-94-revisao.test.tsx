import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");

describe("PET-94 revisão de experiência (menu, painel, equipe)", () => {
  it("rótulos do menu em uma linha e hambúrguer só com o menu recolhido", () => {
    expect(css).toMatch(/\.side \.item span,\s*\.side \.nav-title span \{\s*white-space: nowrap;\s*\}/);
    expect(css).toMatch(/@media \(min-width: 961px\) \{\s*\.topbar \.icon-btn\.menu \{\s*display: none;\s*\}/);
  });

  it("alvos do cartão de avisos e do editar da equipe com 44 px de área de toque", () => {
    expect(css).toMatch(/\.dash \.notes input \{[^}]*padding: 10px;\s*margin: -10px;/);
    expect(css).toMatch(/\.dash \.notes label \{\s*min-height: 44px;\s*\}/);
    expect(css).toMatch(/\.equipe \.head \.icon-btn \{\s*width: 44px;\s*height: 44px;\s*\}/);
  });
});
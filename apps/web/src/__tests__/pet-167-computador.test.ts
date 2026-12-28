import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");

describe("PET-167 · computador em Atendimento e Reservas", () => {
  it("Atendimento: a lista de conversas é mais larga e o nome do tutor não é cortado, só no computador", () => {
    const css = src("styles/app.css");
    const bloco = css.slice(css.indexOf("PET-167"));
    expect(bloco).toMatch(/@media \(min-width: 901px\)/);
    expect(bloco).toMatch(/grid-template-columns: minmax\(340px, 30%\) minmax\(0, 1fr\)/);
    expect(bloco).toMatch(/\.support-item-head strong \{ overflow: visible; text-overflow: clip; white-space: normal;/);
  });

  it("Reservas: o título Dias fechados tem espaço acima, sem perder para o reset de .cr h3", () => {
    const css = src("styles/creche.css");
    expect(css).toMatch(/\.cr \.rv-sub, \.rv-sub \{ margin: 28px 0 12px;/);
  });
});

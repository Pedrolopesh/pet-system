import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = (nome: string) => readFileSync(join(__dirname, "../styles", nome), "utf8");

describe("layout apontado pelo QA completo", () => {
  it("a faixa Dia todo da semana é uma grade, um dia por coluna", () => {
    expect(css("app.css")).toMatch(/\.week-grid-estadias \{[^}]*display: grid;/);
  });
  it("os atalhos do Hoje vencem a regra de navegação do menu", () => {
    expect(css("faixa-dia.css")).toContain(".faixa-dia .faixa-atalhos { display: flex;");
  });
});

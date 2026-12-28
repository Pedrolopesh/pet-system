import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");
const css = src("styles/hoje-156.css");
const bloco = css.slice(css.indexOf("PET-166"));

describe("PET-166 · Hoje no computador", () => {
  it("o conteúdo usa a largura da tela, só no computador", () => {
    expect(bloco).toMatch(/@media \(min-width: 1101px\)/);
    expect(bloco).toMatch(/\.shell \.content:has\(\.quadro-pagina\) \{ max-width: none; \}/);
  });

  it("busca, setas e data não se sobrepõem: a busca encolhe junto com a coluna do topo", () => {
    expect(bloco).toMatch(/\.quadro-topo \.cr-search \{ min-width: 0; \}/);
    expect(bloco).toMatch(/\.quadro-topo > \* \{ min-width: 0; \}/);
    expect(bloco).toMatch(/\.quadro-titulo p \{ white-space: normal; \}/);
  });

  it("as colunas não rolam por dentro", () => {
    expect(bloco).toMatch(/\.quadro-col, \.quadro-lado \{ overflow: visible; max-height: none; \}/);
    expect(src("styles/design.css")).not.toMatch(/\.quadro-col, \.quadro-lado \{[^}]*overflow-y: auto/);
  });

  it("as cinco colunas têm a mesma largura, vazias ou não", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('"minmax(128px, 1fr)"');
    expect(q).not.toContain("0.35fr");
  });
});

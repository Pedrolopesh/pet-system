import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fmtFone } from "@/components/creche/Quadro";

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

  it("revisão: título, aviso e botão quebram linha na coluna; lista da porta sem bolinhas; ficha em 2x2", () => {
    expect(css).toMatch(/\.quadro-col h2, \.quadro-col\.is-vazia h2 \{ display: flex; align-items: baseline; gap: 6px; white-space: nowrap;/);
    expect(css).toMatch(/\.quadro-col \.cs-aviso \{ white-space: nowrap; \}/);
    expect(css).toMatch(/\.quadro-col \.cs-nota \{ white-space: normal;/);
    expect(css).toMatch(/\.quadro-col \.cs-acao > \.btn, \.quadro-col \.quadro-passo \{ white-space: normal;/);
    expect(css).toMatch(/\.quadro-porta-lista \{ list-style: none; margin: 8px 0 0; padding: 0;/);
    expect(css).toMatch(/\.quadro-ficha-fixa \.ficha-atalhos \{ grid-template-columns: repeat\(2,/);
    expect(css).toMatch(/\.quadro-ficha-fixa \.ficha-resumo dd \{ text-align: left;/);
  });

  it("telefone da ficha sai formatado", () => {
    expect(fmtFone("48991118785")).toBe("(48) 99111-8785");
    expect(fmtFone("4833334444")).toBe("(48) 3333-4444");
    expect(fmtFone("+55 48 99111-8785")).toBe("+55 48 99111-8785");
  });

  it("as cinco colunas têm a mesma largura, vazias ou não", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('"minmax(128px, 1fr)"');
    expect(q).not.toContain("0.35fr");
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = process.cwd();
const css = readFileSync(join(raiz, "src/styles/divida-164.css"), "utf8");
const layout = readFileSync(join(raiz, "src/app/layout.tsx"), "utf8");

describe("PET-164 · dívida de layout corrigida", () => {
  it("o CSS da correção vem logo antes do celular.css, que continua sendo o último", () => {
    const imports = [...layout.matchAll(/import "@\/styles\/([\w-]+\.css)"/g)].map((m) => m[1]);
    expect(imports.slice(-2)).toEqual(["divida-164.css", "celular.css"]);
  });

  it("menu e rodapé do site, logo, migalhas e caixas de marcar têm 40 px", () => {
    expect(css).toMatch(/\.site-foot a,[\s\S]*?a:has\(> \.logo\)[\s\S]*?\.cr-crumb a \{[^}]*min-height: 40px;/);
    expect(css).not.toContain("!important");
    // Área de toque de 40 px (padding em content-box) sem aumentar a caixa desenhada, e sem peso de seletor.
    expect(css).toMatch(/input\[type="checkbox"\],\s*input\[type="radio"\] \{[^}]*box-sizing: content-box;[^}]*padding: calc\(\(40px - var\(--caixa, 13px\)\) \/ 2\);/);
    expect(css).toMatch(/\.menu-linha input \{ --caixa: 22px; \}/);
    expect(css).toMatch(/\.shell \.content \{ --caixa: 24px; \}/);
    expect(css).toMatch(/\.diary-pick \{ --caixa: 28px; \}/);
    expect(css).toMatch(/\.vac \.cr-check \{ --caixa: 40px; \}/);
  });

  it("os dias do calendário têm piso de altura acima de 40 px", () => {
    expect(css).toMatch(/\.cal-grid \.cal-cell \{ min-height: 96px; min-width: 40px; \}/);
    expect(css).toMatch(/@media \(max-width: 360px\) \{\s*\.cal-grid \{ gap: 1px; \}/);
    expect(css).toMatch(/\.cal-grid \.cal-cell \{ min-height: 70px; \}/);
  });

  it('"Corrigir data" ocupa as colunas do texto da ficha, não a do ícone', () => {
    expect(css).toMatch(/\.ficha-lista \.quadro-termo-abrir \{\s*grid-column: 2 \/ -1;/);
  });

  it('"Abrir" da lista de pets sai do texto do link e vira só leitura de tela no celular', () => {
    const lista = readFileSync(join(raiz, "src/components/creche/PetsTutores.tsx"), "utf8");
    expect(lista).toContain('<span className="cr-open-txt">Abrir</span>');
    expect(css).toMatch(/\.cr-open \.cr-open-txt \{\s*position: absolute;\s*width: 1px;/);
  });

  it("ficha clínica, receita e página inicial não passam da largura", () => {
    // Só no celular e no tablet (até 960 px); no computador as ações ficam à direita do nome.
    expect(css).toMatch(/@media \(max-width: 960px\) \{\s*\.pet-head > \.pet-actions \{ flex: 1 1 100%;/);
    expect(css).toMatch(/\.rx-toolbar \{ flex-wrap: wrap;/);
    expect(css).toMatch(/\.rx-sheet \{ min-width: 0; max-width: 100%;/);
    expect(css).toMatch(/\.media \{ width: 100%; \}/);
    expect(css).toMatch(/\.portal-foot a \{ transform: none; \}/);
    expect(css).toMatch(/\.mobile-logo \{ min-height: 40px; \}/);
  });

  it("a lista de falhas conhecidas está vazia", async () => {
    const { FALHAS_CONHECIDAS } = await import("../../e2e/falhas-conhecidas");
    expect(FALHAS_CONHECIDAS).toEqual([]);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/styles/pet-243.css"), "utf8");
const bloco = (media: string) => {
  const ini = css.indexOf(`@media (${media}) {`, css.indexOf("PET-261"));
  expect(ini).toBeGreaterThan(-1);
  const fim = css.indexOf("\n}\n", ini);
  return css.slice(ini, fim);
};

describe("PET-261 cartão do Hoje a 320 e 375 px", () => {
  it("selo Sem reserva / Sem saldo não usa reticências e desce de linha", () => {
    const b = bloco("max-width: 720px");
    expect(b).toMatch(/\.cs-extra,\s*\.quadro-col \.cs\[data-tamanho="coluna"\] \.cs-nota \{[^}]*white-space: normal;[^}]*text-overflow: clip;[^}]*overflow-wrap: break-word;[^}]*max-width: 100%;/);
    expect(b).toMatch(/\.cs-extra span \{[^}]*white-space: normal;[^}]*text-overflow: clip;/);
    expect(b).not.toMatch(/text-overflow: ellipsis/);
  });

  it("até 420 px a coluna do texto encolhe (min-width: 0) e usa a largura livre, com o botão na linha de baixo", () => {
    const b = bloco("max-width: 420px");
    expect(b).toMatch(/\.cs-corpo \{\s*grid-template-columns: 40px minmax\(0, 1fr\);/);
    expect(b).toMatch(/\.cs-texto \{[^}]*min-width: 0;/);
    expect(b).toMatch(/\.cs-acao \{[^}]*grid-column: 1 \/ -1;[^}]*grid-row: 2;/);
  });

  it("nome quebra entre palavras e palavra longa quebra por dentro", () => {
    const b = readFileSync(join(process.cwd(), "src/styles/celular.css"), "utf8");
    expect(b).toMatch(/\.quadro-col \.cs-nome \{ white-space: normal; overflow-wrap: break-word; \}/);
    expect(css).toMatch(/\.quadro-col \.cs-nome,\s*\.quadro-col \.cs-situacao \{[^}]*white-space: normal;[^}]*overflow-wrap: break-word;[^}]*word-break: normal;/);
  });

  it("computador não muda: as regras novas ficam só em media de celular", () => {
    const i = css.indexOf("PET-261");
    const resto = css.slice(i);
    expect(resto.match(/@media \(max-width: (720|420)px\)/g)).toHaveLength(2);
    expect(resto).not.toMatch(/@media \(min-width/);
  });
});

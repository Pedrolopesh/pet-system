import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { baseLine } from "@/components/creche/Quadro";

const css = readFileSync(join(process.cwd(), "src/styles/celular.css"), "utf8");
const quadro = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
const bloco = css.slice(css.indexOf("PET-211: Hoje alinhado"));

const pet = (vaccine: string | null, state: string) =>
  ({
    time: "09:00",
    termSignedOn: "2026-01-01",
    carriedOver: false,
    vaccine: { state, label: "", vaccine, dueDay: null, days: null },
  }) as never;

describe("PET-211 · Hoje no celular e no notebook", () => {
  it("a lista de pets não tem marcador nem recuo", () => {
    expect(bloco).toMatch(/\.quadro-col ul,[^{]*\.quadro-grupo > ul,[^{]*\.quadro-porta-lista \{\s*list-style: none;\s*margin-left: 0;\s*padding-left: 0;/);
    expect(bloco).toMatch(/\.quadro-grupo::before \{ content: none; \}/);
    expect(bloco).toMatch(/\.quadro-grupo > \.turma-plate \{ margin-left: 0;/);
  });

  it("PET-217: no celular o aviso de vacina ao lado do botão quebra em duas linhas, sem reticências", () => {
    const celular = css.slice(css.indexOf("PET-217: ao lado do botão"));
    expect(celular).toMatch(/\.quadro-col \.cs-aviso \{ white-space: normal;/);
    expect(celular).toMatch(/\.quadro-col \.cs-aviso > span \{[^}]*text-overflow: clip;[^}]*white-space: normal;/);
  });

  it("os chips das etapas ficam numa faixa única que rola de lado, sem quebrar linha", () => {
    const abas = css.slice(css.indexOf(".quadro-pagina .quadro-abas,"));
    expect(abas.slice(0, 260)).toMatch(/flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(abas).toMatch(/\.quadro-aba \{ flex: 0 0 auto; white-space: nowrap; \}/);
    expect(abas).not.toMatch(/flex-wrap: wrap/);
  });

  it("a etiqueta de serviço extra ('Banho 11h10') e o aviso cabem em uma linha, com reticências se faltar largura", () => {
    expect(bloco).toMatch(/\.quadro-col \.cs-extra span,\s*\.quadro-col \.cs-nota \{\s*white-space: nowrap;\s*overflow: hidden;\s*text-overflow: ellipsis;/);
    expect(bloco).toMatch(/\.quadro-col \.cs-aviso > span \{[^}]*white-space: nowrap;/);
  });

  it("o aviso de vacina usa o nome curto: 'V10 vencida'", () => {
    expect(baseLine(pet("V10", "vencida"), "caminho")).toBe("V10 vencida");
    expect(baseLine(pet("Antirrábica", "vencida"), "casa")).toBe("Antirrábica vencida");
    expect(baseLine(pet(null, "vencida"), "caminho")).toBe("Vacina vencida");
    // PET-217: com o nome do catálogo, o trecho entre parênteses não entra na etiqueta.
    expect(baseLine(pet("V10 (polivalente canina)", "vencida"), "caminho")).toBe("V10 vencida");
  });

  it("as 4 ações do painel lateral ficam numa linha, com 40 px de altura, e o nome continua para o leitor de tela", () => {
    expect(bloco).toMatch(/\.ficha-atalhos,\s*\.quadro-ficha-fixa \.ficha-atalhos \{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
    expect(bloco).toMatch(/\.ficha-atalho,\s*\.quadro-ficha-fixa \.ficha-atalho \{[^}]*min-height: 40px;\s*height: 40px;/);
    expect(quadro).toContain('<span className="ficha-atalho-txt">{a.rotulo}</span>');
  });

  it("nada muda de regra ou de dado: o texto da etapa segue igual", () => {
    expect(baseLine(pet("V10", "em_dia"), "caminho")).toBe("chega 09:00");
    expect(baseLine({ ...(pet("V10", "em_dia") as object), termSignedOn: null } as never, "caminho")).toBe("falta termo");
  });
});

describe("PET-211 · revisão de experiência", () => {
  const rev = css.slice(css.indexOf("PET-211 (revisão de experiência)"));
  it("notebook: Rota e Diário na linha do título, compactos", () => {
    expect(rev).toMatch(/\(min-width: 1101px\) and \(max-width: 1439px\) \{\s*\.quadro-topo \{ grid-template-columns: [^;]*auto auto; \}\s*\.quadro-topo \.quadro-diarios \{ grid-column: auto; grid-row: auto;/);
    // PET-213: só o diário fica no cabeçalho; o texto por extenso aparece também no notebook.
    expect(rev).not.toMatch(/\.quadro-txt-longo \{ display: none; \}/);
  });
  it("chip do serviço extra ocupa a largura do cartão, sem ícone, e a ilustração não passa por cima do botão", () => {
    expect(rev).toMatch(/\.cs-texto > \.cs-extra,[^{]*\{ grid-column: 1 \/ -1; \}/);
    expect(rev).toMatch(/\.quadro-col \.cs-extra svg \{ display: none; \}/);
    expect(rev).toMatch(/\.quadro-col \.cs-retrato \{ grid-column: 2; grid-row: 1 \/ span 2; align-self: start; margin: 0; \}/);
  });
  it("o topo dos cartões alinha: espaço reservado do mesmo tamanho da placa do grupo", () => {
    expect(rev).toMatch(/\.quadro-slot \{ display: block; height: 50px; \}/);
    expect(rev).toMatch(/\.turma-plate \{ display: flex; width: fit-content; min-height: 50px; \}/);
    expect(quadro).toContain('gi === 0 && <span className="quadro-slot"');
  });
  it("celular: sem título repetido nem esteira, cartão em linha compacta com botão de 40 px", () => {
    expect(rev).toMatch(/\.quadro-col > h2 \{[^}]*clip-path: inset\(50%\);/);
    expect(rev).toMatch(/\.quadro-col \.guide-rail \{ display: none; \}/);
    expect(rev).toMatch(/grid-template-columns: 40px minmax\(0, 1fr\) auto;/);
    expect(rev).toMatch(/\.quadro-passo \{\s*width: auto;\s*min-height: 40px;\s*height: 40px;/);
  });
});

describe("PET-220 · marcadores e chips dentro do cartão em 390 px", () => {
  const marca = "@media (max-width: 720px) {\n  .quadro-col > h2";
  it("o porte só flutua sobre o cartão no computador; no celular nada é posicionado por cima", () => {
    expect(css.slice(0, css.indexOf(marca))).toMatch(/@media \(min-width: 721px\) \{[\s\S]*\.quadro-porte \{\s*position: absolute;/);
    expect(css.slice(css.indexOf(marca))).not.toMatch(/\.quadro-porte \{[^}]*position: absolute/);
  });
  it("'Pequenos · 2' é título de grupo: texto sem caixa nem ícone, na largura da coluna", () => {
    const t = css.slice(css.indexOf("PET-220: título de grupo do Hoje"));
    expect(t).toMatch(/\.quadro-col \.quadro-grupo > \.turma-plate \{[^}]*width: 100%;[^}]*margin-left: 0;[^}]*background: transparent;[^}]*border: 0;/);
    expect(t).toMatch(/\.turma-plate-service,\s*\.quadro-col \.quadro-grupo > \.turma-plate svg \{ display: none; \}/);
  });
  it("etiquetas e avisos não passam da largura do cartão e a lista não tem marcador solto", () => {
    expect(bloco).toMatch(/\.quadro-col \.cs-extra,\s*\.quadro-col \.cs-nota \{ max-width: 100%; min-width: 0; overflow: hidden; \}/);
    expect(bloco).toMatch(/\.quadro-col \.cs-aviso \{ display: flex;[^}]*min-width: 0;/);
    expect(bloco).toMatch(/list-style: none;/);
  });
});

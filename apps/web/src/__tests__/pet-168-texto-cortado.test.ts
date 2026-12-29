import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = process.cwd();
const lido = (f: string) => readFileSync(join(raiz, f), "utf8");
const celular = lido("src/styles/celular.css");
const bloco = celular.slice(celular.indexOf("PET-168"));

describe("PET-168 · textos cortados", () => {
  it("o bloco fica no celular.css, o último a carregar", () => {
    expect(celular).toContain("PET-168");
  });

  it("cartão da Agenda do dia: a etiqueta e o tutor somem inteiros quando o cartão é baixo", () => {
    expect(bloco).toMatch(/\.day-grid \.appt\.cs \{ container-type: size;/);
    expect(bloco).toMatch(/@container agenda-card \(max-height: 107px\) \{\s*\.day-grid \.appt\.cs \.cs-nota \{ display: none; \}/);
    expect(bloco).toMatch(/@container agenda-card \(max-height: 83px\) \{\s*\.day-grid \.appt\.cs \.cs-tutor \{ display: none; \}/);
  });

  it("o tutor do cartão é uma linha só, com reticências, quando aparece", () => {
    expect(bloco).toMatch(/\.appt\.cs \.cs-tutor \{\s*display: block;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/s);
  });

  it("nome de produto quebra por inteiro nas listas de Produtos, Vender, carrinho e Repor estoque", () => {
    const regra = bloco.match(/\.products \.prod-nome,[^{]*\{([^}]*)\}/s)![0];
    for (const alvo of [".pos .prod-info .name", ".ln strong", ".low .name"]) expect(regra).toContain(alvo);
    expect(regra).toMatch(/overflow: visible/);
    expect(regra).toMatch(/white-space: normal/);
    expect(regra).toMatch(/overflow-wrap: anywhere/);
  });

  it("a medição conta texto cortado, o cenário tem cartões de 30 e 60 minutos e nome inteiro de produto, e sem exceção", () => {
    expect(lido("e2e/layout.spec.ts")).toContain("texto cortado: ");
    const fix = lido("e2e/fixtures.ts");
    expect(fix).toContain("Escova Rasqueadeira");
    expect(fix).toContain('um(801, "13:00", "14:00"');
    expect(fix).toContain('um(802, "16:00", "16:30"');
    expect(lido("e2e/falhas-conhecidas.ts")).toMatch(/FALHAS_CONHECIDAS: FalhaConhecida\[\] = \[\];/);
    expect(lido("e2e/excecoes.ts")).toMatch(/EXCECOES: Excecao\[\] = \[\];/);
  });
});

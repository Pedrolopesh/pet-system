import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Falha } from "../../e2e/excecoes";
import { FALHAS_CONHECIDAS, falhaConhecida, MOTIVO_DIVIDA, type FalhaConhecida } from "../../e2e/falhas-conhecidas";
import { descobrirRotas } from "../../e2e/rotas";

const raiz = process.cwd();

describe("PET-152 · falhas conhecidas (dívida do card PET-164)", () => {
  const lista: FalhaConhecida[] = [
    { rota: "/app/calendario", regra: "toque", elemento: "button.cal-cell", motivo: MOTIVO_DIVIDA },
    { rota: "/", regra: "largura", elemento: "frame", largura: 320, motivo: MOTIVO_DIVIDA },
    { rota: "*", regra: "toque", elemento: "input", medida: "13x13", motivo: MOTIVO_DIVIDA },
  ];
  const dia: Falha = { regra: "toque", elemento: 'button.cal-cell "12"', medida: "90x38px, mínimo 40x40px" };

  it("a falha antiga passa, na rota, na regra e no elemento listados", () => {
    expect(falhaConhecida(lista, "/app/calendario", 390, dia)).toBe(true);
    expect(falhaConhecida(lista, "/app/calendario (gaveta Novo evento)", 390, dia)).toBe(true);
  });

  it("falha nova continua falhando: outra rota, outra regra ou outro elemento", () => {
    expect(falhaConhecida(lista, "/app/agenda", 390, dia)).toBe(false);
    expect(falhaConhecida(lista, "/app/calendario", 390, { ...dia, regra: "largura" })).toBe(false);
    expect(falhaConhecida(lista, "/app/calendario", 390, { ...dia, elemento: "button.novo-botao" })).toBe(false);
  });

  it("a largura e a medida limitam a dívida", () => {
    const moldura: Falha = { regra: "largura", elemento: "div.frame", medida: "vai de 0px a 340px numa tela de 320px" };
    expect(falhaConhecida(lista, "/", 320, moldura)).toBe(true);
    expect(falhaConhecida(lista, "/", 390, moldura)).toBe(false);
    const caixa: Falha = { regra: "toque", elemento: "input.check", medida: "13x13px, mínimo 40x40px" };
    expect(falhaConhecida(lista, "/app/equipe", 390, caixa)).toBe(true);
    expect(falhaConhecida(lista, "/app/equipe", 390, { ...caixa, medida: "13x20px, mínimo 40x40px" })).toBe(false);
  });

  it("toda linha do repositório tem o motivo da dívida e aponta para uma rota que existe", () => {
    const rotas = descobrirRotas(join(raiz, "src/app")).map((r) => r.rota);
    for (const c of FALHAS_CONHECIDAS) {
      expect(c.motivo).toBe(MOTIVO_DIVIDA);
      if (c.rota !== "*") expect(rotas, c.rota).toContain(c.rota);
    }
  });
});

describe("PET-152 · tela de erro do Next", () => {
  const spec = readFileSync(join(raiz, "e2e/layout.spec.ts"), "utf8");

  it("a medição falha com 'tela de erro' em vez de medir os botões Reload e Back", () => {
    expect(spec).toContain('document.documentElement.id === "__next_error__"');
    expect(spec).toContain("tela de erro do Next");
    expect(spec).toMatch(/await falharSeTelaDeErro\(page, onde\);\s*return medirElementos\(page\);/);
  });

  it("a causa vem do erro de JavaScript da página", () => {
    expect(spec).toContain('page.on("pageerror"');
  });

  it("as respostas de teste são tipadas pelos contratos (formato errado derruba o tsc)", () => {
    const fixtures = readFileSync(join(raiz, "e2e/fixtures.ts"), "utf8");
    for (const tipo of ["Hoje", "PetFicha", "ShopRules", "MarketingList", "TutorMe", "InstagramStatus", "QuoteOptions"]) {
      expect(fixtures, tipo).toContain(tipo);
    }
    expect(fixtures).toMatch(/satisfies Appointment/);
  });
});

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
    { rota: "/app/equipe", regra: "toque", elemento: "input", medida: "13x13", motivo: MOTIVO_DIVIDA },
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

  it('rota "*" não vale, e a dívida não esconde falha em tela fora da lista', () => {
    const curinga: FalhaConhecida[] = [{ rota: "*", regra: "toque", elemento: "input", motivo: MOTIVO_DIVIDA }];
    const caixa: Falha = { regra: "toque", elemento: "input.check", medida: "24x24px, mínimo 40x40px" };
    const logo: Falha = { regra: "toque", elemento: 'a "Pet System"', medida: "110x30px, mínimo 40x40px" };
    expect(falhaConhecida(curinga, "/app/tela-nova", 390, caixa)).toBe(false);
    expect(falhaConhecida(FALHAS_CONHECIDAS, "/app/tela-nova", 390, caixa)).toBe(false);
    expect(falhaConhecida(FALHAS_CONHECIDAS, "/app/tela-nova", 390, logo)).toBe(false);
  });

  it("a largura e a medida limitam a dívida", () => {
    const moldura: Falha = { regra: "largura", elemento: "div.frame", medida: "vai de 0px a 340px numa tela de 320px" };
    expect(falhaConhecida(lista, "/", 320, moldura)).toBe(true);
    expect(falhaConhecida(lista, "/", 390, moldura)).toBe(false);
    const caixa: Falha = { regra: "toque", elemento: "input.check", medida: "13x13px, mínimo 40x40px" };
    expect(falhaConhecida(lista, "/app/equipe", 390, caixa)).toBe(true);
    expect(falhaConhecida(lista, "/app/equipe", 390, { ...caixa, medida: "13x20px, mínimo 40x40px" })).toBe(false);
  });

  it("PET-164: a lista real está vazia e nenhuma falha do log antigo passa por ela", () => {
    expect(FALHAS_CONHECIDAS).toEqual([]);
    const toque = (elemento: string, medida: string): Falha => ({ regra: "toque", elemento, medida });
    const velhas: [string, number, Falha][] = [
      ["/", 390, toque('a "Pet shop"', "57x21px, mínimo 40x40px")],
      ["/precos", 1440, toque('a "Pedro Lopes"', "81x19px, mínimo 40x40px")],
      ["/creche", 320, toque('a "código no GitHub"', "113x19px, mínimo 40x40px")],
      ["/agendar", 390, toque('a "PetSystem"', "106x30px, mínimo 40x40px")],
      ["/portal", 390, toque('a "Pet System"', "110x30px, mínimo 40x40px")],
      ["/app/hoje", 1280, toque('button.btn.ghost.sm.quadro-termo-abrir "Corrigir data"', "26x44px, mínimo 40x40px")],
      ["/app/clientes/ficha", 1280, toque('a "Pets e tutores"', "1216x21px, mínimo 40x40px")],
      ["/app/clinica/pet", 390, toque('a.crumb "Clínica"', "362x24px, mínimo 40x40px")],
      ["/app/clientes/ficha (gaveta Atualizar vacina)", 320, toque('a "Pets e tutores"', "292x21px, mínimo 40x40px")],
      ["/app/clientes", 390, { regra: "texto", elemento: 'a.btn.ghost.cr-open "Abrir"', medida: "fonte 0px, mínimo 14px" }],
      ["/app/clinica/pet", 430, { regra: "largura", elemento: 'button.btn "Novo atendimento"', medida: "vai de 263px a 446px numa tela de 430px" }],
      ["/app/clinica/pet", 430, { regra: "largura", elemento: "página", medida: "largura 446px > tela 430px" }],
      ["/app/clinica/receita", 320, { regra: "largura", elemento: "article.rx-sheet", medida: "vai de 14px a 375px numa tela de 320px" }],
      ["/app/clinica/receita", 320, { regra: "largura", elemento: "strong", medida: "vai de 144px a 324px numa tela de 320px" }],
    ];
    for (const [rota, largura, falha] of velhas) {
      expect(falhaConhecida(FALHAS_CONHECIDAS, rota, largura, falha), `${rota} ${largura} ${falha.elemento}`).toBe(false);
    }
    const novas: [string, number, Falha][] = [
      ["/app/agenda", 390, toque('a "Pets e tutores"', "292x21px, mínimo 40x40px")],
      ["/app/clinica/pet", 390, { regra: "largura", elemento: 'button.btn "Novo atendimento"', medida: "vai de 263px a 446px numa tela de 390px" }],
      ["/app/clinica/receita", 390, { regra: "largura", elemento: "article.rx-sheet", medida: "vai de 14px a 375px numa tela de 390px" }],
      ["/app/clinica/receita", 320, { regra: "largura", elemento: "article.rx-sheet", medida: "vai de 14px a 500px numa tela de 320px" }],
      ["/", 390, toque('a "Fale conosco"', "80x21px, mínimo 40x40px")],
      ["/app/hoje", 390, toque('a "PetSystem"', "106x44px, mínimo 40x40px")],
    ];
    for (const [rota, largura, falha] of novas) {
      expect(falhaConhecida(FALHAS_CONHECIDAS, rota, largura, falha), `${rota} ${largura} ${falha.elemento}`).toBe(false);
    }
  });

  it("toda linha do repositório tem o motivo da dívida e aponta para uma rota que existe", () => {
    const rotas = descobrirRotas(join(raiz, "src/app")).map((r) => r.rota);
    for (const c of FALHAS_CONHECIDAS) {
      expect(c.motivo).toBe(MOTIVO_DIVIDA);
      expect(c.rota, 'rota "*" não vale: a dívida é por rota exata').not.toBe("*");
      expect(rotas, c.rota).toContain(c.rota);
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

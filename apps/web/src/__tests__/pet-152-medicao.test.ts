import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ESTADOS } from "../../e2e/estados";
import { descreverFalhas, EXCECOES, excecaoVale, type Excecao } from "../../e2e/excecoes";
import { NOME_CRECHE } from "../../e2e/fixtures";
import { descobrirRotas, urlDaRota } from "../../e2e/rotas";

const raiz = process.cwd();
const temporarias: string[] = [];
afterEach(() => {
  for (const d of temporarias.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("PET-152 · lista de rotas gerada do projeto", () => {
  it("cobre /app, /portal, /agendar e as telas públicas", () => {
    const rotas = descobrirRotas(join(raiz, "src/app")).map((r) => r.rota);
    for (const r of ["/", "/app", "/app/hoje", "/app/clientes/ficha", "/portal", "/portal/reservas", "/agendar", "/entrar", "/precos", "/creche"]) {
      expect(rotas).toContain(r);
    }
  });

  it("tela nova entra sozinha, sem mexer em lista nenhuma", () => {
    const dir = mkdtempSync(join(tmpdir(), "pet152-"));
    temporarias.push(dir);
    writeFileSync(join(dir, "page.tsx"), "");
    mkdirSync(join(dir, "app", "tela-nova"), { recursive: true });
    writeFileSync(join(dir, "app", "tela-nova", "page.tsx"), "");
    writeFileSync(join(dir, "app", "tela-nova", "Parte.tsx"), "");
    expect(descobrirRotas(dir).map((r) => r.rota)).toEqual(["/", "/app/tela-nova"]);
  });

  it("as fichas abrem com um pet e as telas do tutor com a creche de teste", () => {
    expect(urlDaRota("/app/clientes/ficha")).toMatch(/\?id=/);
    expect(urlDaRota("/app/clinica/pet")).toMatch(/\?id=/);
    expect(urlDaRota("/portal")).toMatch(/\?loja=ctd-/);
    expect(urlDaRota("/agendar")).toMatch(/\?loja=ctd-/);
    expect(urlDaRota("/app/hoje")).toBe("/app/hoje/");
  });

  it("os dados de teste usam o nome comprido da creche", () => {
    expect(NOME_CRECHE).toBe("CTD - Centro de Treinamento Canino");
  });
});

describe("PET-152 · regras da medição", () => {
  const spec = readFileSync(join(raiz, "e2e/layout.spec.ts"), "utf8");

  it("mede as cinco larguras do card", () => {
    expect(spec).toContain("const LARGURAS = [320, 390, 430, 1280, 1440];");
  });

  it("falha por largura, texto abaixo de 14 px, campo abaixo de 16 px e toque abaixo de 40 px", () => {
    expect(spec).toMatch(/regra: "largura"/);
    expect(spec).toMatch(/parseFloat\(s\.fontSize\) < 14/);
    expect(spec).toMatch(/parseFloat\(s\.fontSize\) < 16/);
    expect(spec).toMatch(/r\.width < 40 \|\| r\.height < 40/);
  });

  it("gavetas, folhas e o menu Mais entram como estados medidos", () => {
    const nomes = ESTADOS.map((e) => e.nome).join(" | ");
    expect(nomes).toContain("Mais");
    expect(nomes).toContain("Instale o aplicativo");
    expect(ESTADOS.some((e) => e.rota === "/app/clientes/ficha" && e.botao)).toBe(true);
  });
});

describe("PET-152 · exceções e mensagem", () => {
  const falha = { regra: "toque" as const, elemento: 'a.chip "Ver todos"', medida: "30x30px, mínimo 40x40px" };

  it("a mensagem diz rota, largura, elemento e medida", () => {
    expect(descreverFalhas("/app/hoje", 390, [falha])).toBe(
      '/app/hoje em 390px:\n- toque: a.chip "Ver todos" (30x30px, mínimo 40x40px)',
    );
  });

  it("exceção só vale na rota, na regra e no elemento listados", () => {
    const lista: Excecao[] = [{ rota: "/app/hoje", seletor: "a.chip", regra: "toque", motivo: "exemplo" }];
    expect(excecaoVale(lista, "/app/hoje", falha)).toBe(true);
    expect(excecaoVale(lista, "/app/agenda", falha)).toBe(false);
    expect(excecaoVale(lista, "/app/hoje", { ...falha, regra: "largura" })).toBe(false);
    expect(excecaoVale(lista, "/app/hoje", { ...falha, elemento: "button" })).toBe(false);
  });

  it("exceção sem motivo não vale", () => {
    expect(excecaoVale([{ rota: "/app/hoje", seletor: "*", regra: "toque", motivo: " " }], "/app/hoje", falha)).toBe(false);
  });

  it("toda exceção do repositório tem motivo", () => {
    for (const e of EXCECOES) expect(e.motivo.trim(), `${e.rota} ${e.seletor}`).not.toBe("");
  });
});

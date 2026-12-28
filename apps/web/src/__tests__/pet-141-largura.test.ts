import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { descobrirRotas } from "../../e2e/rotas";

const raiz = process.cwd();
const css = (f: string) => readFileSync(join(raiz, "src/styles", f), "utf8");
const bloco = (texto: string, inicio: string) => {
  const i = texto.indexOf(inicio);
  expect(i, `trecho "${inicio}" não encontrado`).toBeGreaterThanOrEqual(0);
  return texto.slice(i);
};

describe("PET-141 · nenhuma tela passa da largura do celular", () => {
  // PET-152: a lista escrita à mão saiu. As rotas vêm das pastas (e2e/rotas.ts) e a medição de
  // layout (e2e/layout.spec.ts) abre cada uma em 320, 390, 430, 1280 e 1440 px.
  it("toda pasta com page.tsx de /app, /portal e /agendar entra na medição de layout", () => {
    const esperadas: string[] = [];
    const anda = (dir: string, url: string) => {
      for (const nome of readdirSync(dir)) {
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) anda(caminho, `${url}/${nome}`);
        else if (nome === "page.tsx") esperadas.push(url);
      }
    };
    for (const p of ["app", "portal", "agendar"]) anda(join(raiz, "src/app", p), `/${p}`);
    const medidas = descobrirRotas(join(raiz, "src/app")).map((r) => r.rota);
    for (const rota of esperadas) expect(medidas).toContain(rota);
  });

  it("o celular.css é o último a carregar, depois do design.css que travava o topo", () => {
    const layout = readFileSync(join(raiz, "src/app/layout.tsx"), "utf8");
    const imports = [...layout.matchAll(/import "@\/styles\/([\w-]+)\.css";/g)].map((m) => m[1]);
    expect(imports.at(-1)).toBe("celular");
    expect(imports.indexOf("celular")).toBeGreaterThan(imports.indexOf("design"));
  });

  it("topo: o nome da creche encolhe e quebra, o selo e o sair ficam inteiros, sem reticências", () => {
    const celular = css("celular.css");
    const topo = bloco(celular, "@media (max-width: 960px)");
    expect(topo).toMatch(/\.shell \.topbar \.brand \{ flex: 1 1 0; min-width: 0; \}/);
    expect(topo).toMatch(/-webkit-line-clamp: unset;/);
    expect(topo).toMatch(/white-space: normal;\s*overflow-wrap: anywhere;/);
    expect(topo).toMatch(/\.shell \.topbar \.topbar-user \{ flex: none;/);
    // a barra de baixo nunca é mais larga que a tela
    expect(topo).toMatch(/\.shell \.bottom-nav \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); max-width: 100vw; \}/);
    // em 320 a 400 px o círculo da marca sai e o nome inteiro fica
    const estreito = bloco(celular, "@media (max-width: 400px)");
    expect(estreito).toMatch(/\.creche-mark \{ width: 28px; height: 28px; flex: none;/);
    expect(estreito).not.toMatch(/\.creche-mark \{ display: none/);
    // sair e o selo têm área de toque de 40 px ou mais e não encolhem
    expect(topo).toMatch(/\.topbar-user \.icon-btn \{ flex: none; width: 44px; min-width: 44px; height: 44px; min-height: 44px; \}/);
    expect(topo).toMatch(/\.shell \.topbar \.demo \{ flex: none; white-space: nowrap; min-height: 40px; \}/);
  });

  it("a causa: o design.css fixa flex: none no .brand e só o celular.css, que vem depois, vence", () => {
    const design = css("design.css");
    expect(design).toMatch(/\.shell \.topbar \.brand \{[^}]*flex: none;/);
    expect(css("celular.css")).toMatch(/\.shell \.topbar \.brand \{ flex: 1 1 0; min-width: 0; \}/);
  });

  it("a casca e o conteúdo podem encolher, e imagens nunca passam da coluna", () => {
    const celular = css("celular.css");
    expect(celular).toMatch(/\.shell \.content \{ min-width: 0; \}/);
    expect(celular).toMatch(/\.shell \.content > \* \{ min-width: 0; \}/);
    expect(celular).toMatch(/\.shell \.content video \{ max-width: 100%; \}/);
  });

  it("no computador o conteúdo segue limitado a 1280 px e centralizado: o celular.css só limita a largura até 960 px", () => {
    expect(css("design.css")).toMatch(/\.shell \.content \{[^}]*max-width: 1280px;[^}]*margin-inline: auto;/);
    const celular = css("celular.css");
    const fora = celular.slice(0, celular.indexOf("@media"));
    expect(fora).not.toMatch(/\.shell \.content[^{]*\{[^}]*max-width: 100%/);
    expect(fora).not.toMatch(/\.shell \.content > \*[^{]*\{[^}]*max-width: 100%/);
    const dentro = bloco(celular, "@media (max-width: 960px)");
    expect(dentro.slice(0, 250)).toMatch(/\.shell \.content > \* \{ max-width: 100%; \}/);
  });

  it("Pacotes e Pedidos: colunas com minmax(0, 1fr), nunca 1fr puro", () => {
    const celular = bloco(css("celular.css"), "@media (max-width: 900px)");
    expect(celular).toMatch(/\.cr-pk-grid,\s*\.cr-ficha-grid,\s*\.cr-grid-2 \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(celular).toMatch(/\.cr-alert \{ flex-wrap: wrap;/);
    expect(celular).toMatch(/\.tq-actions \.btn \{ width: 100%; min-height: 44px;/);
    expect(celular).toMatch(/\.tq-prices li > span \{ min-width: 0; overflow-wrap: anywhere; \}/);
  });

  it("Saldo de cada pet vira cartão, com número grande e ação de 44 px", () => {
    const creche = css("creche.css");
    expect(creche).toContain("@media (min-width: 900px) { .pk-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }");
    expect(creche).toMatch(/\.pk-card-numero \{ font-size: 24px;/);
    expect(creche).toMatch(/\.pk-card-renovar \{ width: 100%; min-height: 44px; \}/);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const estilos = join(__dirname, "../styles");
const css = (nome: string) => readFileSync(join(estilos, nome), "utf8");
const todos = readdirSync(estilos).filter((f) => f.endsWith(".css"));
const layout = readFileSync(join(__dirname, "../app/layout.tsx"), "utf8");

describe("PET-145: Nunito Sans, escala de texto e topo", () => {
  it("carrega só a Nunito Sans, nos pesos 400, 700 e 800", () => {
    expect(layout).toMatch(/Nunito_Sans\(\{[^}]*weight: \[[^\]]*"400"[^\]]*"700"[^\]]*"800"/);
    expect(layout).not.toMatch(/Montserrat|Open_Sans/);
  });

  it("nenhuma folha de estilo usa as fontes antigas e as duas variáveis apontam para a mesma família", () => {
    for (const f of todos) expect(css(f), f).not.toMatch(/Montserrat|Open Sans|--font-display|--font-body/);
    const base = css("base.css");
    expect(base).toMatch(/--font: var\(--font-nunito\)/);
    expect(base).toMatch(/--display: var\(--font\);/);
  });

  it("nenhum tamanho de letra fica abaixo de 14 px", () => {
    for (const f of todos) {
      for (const m of css(f).matchAll(/font-size:\s*([\d.]+)px/g)) {
        expect(Number(m[1]), `${f}: ${m[0]}`).toBeGreaterThanOrEqual(14);
      }
    }
  });

  it("texto de leitura em 16 px, título em 800 e botão em 16 px", () => {
    const base = css("base.css");
    expect(base).toMatch(/body \{[^}]*font-size: 16px;/);
    expect(base).toMatch(/h1,\s*h2,\s*h3 \{[^}]*font-weight: 800;/);
    expect(base).toMatch(/\.btn \{[^}]*font-weight: 700;[^}]*font-size: 16px;/);
  });

  it("campo de formulário nunca fica abaixo de 16 px", () => {
    expect(css("celular.css")).toMatch(/input:not\(\[type="checkbox"\]\)[^{]*select,\s*textarea \{ font-size: 16px; \}/);
  });

  it("o nome da creche no topo quebra sem reticências, e o topo cresce no celular", () => {
    const c = css("celular.css");
    expect(c).toMatch(/\.brand-text strong \{[^}]*-webkit-line-clamp: unset;[^}]*overflow: visible;[^}]*font-size: 16px;/);
    expect(c).not.toMatch(/\.topbar \.brand[^{]*\{[^}]*text-overflow: ellipsis/);
    expect(c).toMatch(/\.shell \.topbar \{[^}]*height: auto;[^}]*min-height: calc\(68px/);
  });

  it("abaixo de 360 px o selo desce para uma linha própria", () => {
    const c = css("celular.css");
    expect(c).toMatch(/@media \(max-width: 359px\) \{[^}]*flex-wrap: wrap;/);
    expect(c).toMatch(/\.topbar-user \{ display: contents; \}/);
    expect(c).toMatch(/\.topbar-user \.demo \{ order: 3;/);
  });
});

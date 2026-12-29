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

  it("todo <small> sem tamanho próprio fica em 14 px e as variáveis --f-* nunca passam abaixo disso", () => {
    expect(css("base.css")).toMatch(/\nsmall \{\s*font-size: 14px;/);
    for (const f of todos) {
      for (const m of css(f).matchAll(/--f-[\w-]+:\s*([\d.]+)px/g)) {
        expect(Number(m[1]), `${f}: ${m[0]}`).toBeGreaterThanOrEqual(14);
      }
    }
  });

  it("frases e mensagens ficam em 16/24 e só rótulo, hora e contagem em 14", () => {
    const cr = css("creche.css");
    for (const sel of [".cr-alert p", ".cr-note", ".cr-empty", ".cr-todo p", ".tq-steps", ".cr-empty-box p", ".cr-confirm"]) {
      const re = new RegExp(sel.replace(/[.]/g, "\\.") + " \\{[^}]*font-size: 16px; line-height: 24px;");
      expect(cr, sel).toMatch(re);
    }
  });

  it("título de tela em 24 (linha de 30 px) no celular, sem nowrap que estoure a largura", () => {
    expect(css("app.css")).toMatch(/\.page-head h2 \{\s*font-size: 24px;\s*line-height: 1\.25;/);
    const pl = css("planta.css");
    // PET-156: o título do Hoje encolhe com a largura (clamp) e fica em uma linha, entre as setas do dia.
    expect(pl).toMatch(/\.quadro-pagina \.quadro-titulo h1 \{\s*font-size: clamp\(16px, 5\.2vw, 22px\);\s*line-height: 1\.25;\s*white-space: nowrap;/);
  });

  it("Hoje no celular: data curta e fileira de chips com indicador de mais conteúdo", () => {
    const hoje = readFileSync(join(__dirname, "../components/creche/Hoje.tsx"), "utf8");
    expect(hoje).toContain('className="quadro-data-long"');
    expect(hoje).toContain('className="quadro-data-short"');
    expect(hoje).toMatch(/SHORT_MONTH = new Intl\.DateTimeFormat\("pt-BR", \{ weekday: "short", day: "numeric", month: "long"/);
    const pl = css("planta.css");
    expect(pl).toMatch(/\.quadro-pagina \.quadro-data-long \{ display: none; \}/);
    expect(pl).toMatch(/\.quadro-pagina \.quadro-data-short \{ display: inline; \}/);
    expect(pl).toMatch(/\.quadro-pagina \.quadro-abas \{\s*flex-wrap: nowrap;\s*overflow-x: auto;\s*scrollbar-width: thin;/);
    expect(css("design.css")).toMatch(/\.quadro-data-short \{ display: none; \}/);
  });

  it("filtro de clientes: rótulo curto e chip sem quebra", () => {
    const pets = readFileSync(join(__dirname, "../components/creche/PetsTutores.tsx"), "utf8");
    expect(pets).toContain('["vacina_30", "Vencem em 30 d."]');
    expect(css("creche.css")).toMatch(/\.cr-chip \{[^}]*white-space: nowrap;/);
  });

  it("nome do produto quebra em linhas e mostra o nome completo no title", () => {
    const d = css("design.css");
    expect(d).toMatch(/\.products \.prod-nome \{[^}]*display: block;[^}]*white-space: normal;[^}]*overflow-wrap: break-word;/);
    const board = readFileSync(join(__dirname, "../components/app/ProductsBoard.tsx"), "utf8");
    expect(board).toMatch(/className="prod-nome" title=\{p\.name\}/);
  });
});

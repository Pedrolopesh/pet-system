import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DogBySize } from "@/components/design";

// PET-130: responsivo, rodada 1. Como nos outros cards de layout, o CSS é conferido lendo o arquivo.
const css = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
const bloco = css.slice(css.indexOf("PET-130: responsivo"));
const media = (largura: string) => {
  const i = bloco.indexOf(`@media (max-width: ${largura})`);
  expect(i).toBeGreaterThan(-1);
  return bloco.slice(i);
};

describe("campos de data e hora no iPhone (PET-130)", () => {
  it("todos os campos de data e hora trocam a aparência nativa e nunca passam da caixa", () => {
    const m = bloco.match(/input\[type="date"\],[\s\S]*?\{([^}]*)\}/);
    expect(m).toBeTruthy();
    const regra = m![1]!;
    for (const tipo of ["date", "time", "datetime-local"]) expect(bloco).toContain(`input[type="${tipo}"]`);
    expect(regra).toContain("-webkit-appearance: none");
    expect(regra).toMatch(/[^-]appearance: none/);
    expect(regra).toContain("min-width: 0");
    expect(regra).toContain("max-width: 100%");
  });

  it("campos de formulário podem encolher dentro da gaveta e do cartão", () => {
    expect(bloco).toMatch(/\.field,\s*\.field > \*,\s*\.cr-two > \*,\s*\.form-grid > \* \{\s*min-width: 0;/);
  });
});

describe("cabeçalho com botões no celular (PET-130)", () => {
  it("as ações viram grade de duas colunas e o texto quebra em vez de ser cortado", () => {
    const r = media("720px");
    expect(r).toMatch(/\.page-actions > \* \{[^}]*flex: 1 1 calc\(50% - 4px\);[^}]*white-space: normal;/);
  });
});

describe("serviços e pacotes em cartões no celular (PET-130)", () => {
  it("a tabela deixa de ser tabela abaixo de 720 px, com o preço no canto do cartão", () => {
    const r = media("720px");
    expect(r).toMatch(/\.sv-table thead \{ display: none; \}/);
    expect(r).toMatch(/\.sv-table tr \{\s*display: grid;/);
    expect(r).toMatch(/\.sv-table td:nth-child\(4\) \{ grid-area: 1 \/ 2;[^}]*white-space: nowrap/);
    expect(r).toMatch(/\.sv-table td:nth-child\(6\) \.btn \{ width: 100%; \}/);
  });
});

describe("valores em R$, marca, vender e produtos (PET-130)", () => {
  it("relatórios usam uma coluna e o painel quebra o valor longo no celular", () => {
    const r = media("520px");
    // precisa vencer `.shell.creche .stats` (app.css), que tem mais especificidade
    expect(r).toMatch(/\.shell\.creche \.reports \.stats \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(r).toMatch(/\.dash \.stats \.stat-value[\s\S]*?overflow-wrap: anywhere/);
  });

  it("o texto de ajuda do logo não herda o tamanho de título da classe .logo", () => {
    expect(bloco).toMatch(/\.brand-image\.logo \{[^}]*font-size: inherit;/);
    expect(bloco).toMatch(/\.brand-image > small \{ font-size: 14px;/);
  });

  it("a faixa para cobrar quebra em linhas e os cartões do caixa não passam da tela", () => {
    expect(bloco).toMatch(/\.pos \.to-bill \.chips \{ flex-wrap: wrap; overflow: visible;/);
    expect(bloco).toMatch(/\.pos \.to-bill \.chip \{[^}]*white-space: normal;/);
    expect(bloco).toMatch(/\.tile \.row \{ flex-wrap: wrap; \}/);
  });

  it("produtos: as categorias quebram linha e o botão fixo tem fundo próprio", () => {
    expect(bloco).toMatch(/\.products \.prod-chips \.chips \{ flex-wrap: wrap; overflow: visible; margin-inline: 0;/);
    expect(bloco).toMatch(/\.shell \.products \.prod-novo \{[^}]*background: var\(--bg\);/);
  });
});

describe("topo e agendamento online no celular (PET-130)", () => {
  it("o nome longo da creche quebra em duas linhas e o selo não encolhe", () => {
    const r = media("960px");
    expect(r).toMatch(/\.brand-text strong \{[^}]*-webkit-line-clamp: 2;[^}]*white-space: normal;/);
    expect(r).toMatch(/\.shell \.topbar \.demo \{ flex: none; white-space: nowrap; \}/);
  });

  it("a página de agendar não rola para o lado: colunas com minmax(0, 1fr) e serviços em uma coluna", () => {
    expect(bloco).toMatch(/\.booking,\s*\.tutor-home,\s*\.tutor-entry \{ grid-template-columns: minmax\(0, 1fr\);/);
    expect(bloco).toMatch(/\.service-list \{ grid-template-columns: repeat\(auto-fill, minmax\(min\(220px, 100%\), 1fr\)\);/);
    expect(media("640px")).toMatch(/\.steps-bar \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); overflow: visible;/);
  });
});

describe("etapas e abas em 320 px (PET-130)", () => {
  it("as etapas do agendamento viram 2x2 abaixo de 380 px", () => {
    expect(media("380px")).toMatch(/\.steps-bar \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  });

  it("as abas de serviços medem 44 px, quebram linha e o cartão não cresce com elas", () => {
    expect(bloco).toMatch(/\.cal-layers button \{ min-height: 44px; \}/);
    expect(bloco).toMatch(/\.cr-card \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(media("720px")).toMatch(/\.cal-layers \{ display: flex; flex-wrap: wrap; max-width: 100%; \}/);
  });
});

describe("Hoje e Pets e tutores no celular (PET-130, revisão de experiência)", () => {
  const planta = readFileSync(join(process.cwd(), "src/styles/planta.css"), "utf8");
  const rev = planta.slice(planta.indexOf("PET-130 (revisão de experiência)"));
  it("as abas do quadro rolam de lado sem cortar chip e o título do dia fica em uma linha", () => {
    expect(rev).toMatch(/\.quadro-pagina \.quadro-abas \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(rev).toMatch(/\.quadro-pagina \.quadro-aba \{\s*flex: 0 0 auto;\s*white-space: nowrap;/);
    expect(rev).toMatch(/\.quadro-pagina \.quadro-titulo h1 \{[^}]*white-space: nowrap;/);
  });
  it("a ficha do pet põe o retrato pequeno ao lado do nome", () => {
    expect(rev).toMatch(/\.quadro-ficha \{\s*grid-template-columns: 56px minmax\(0, 1fr\);/);
    expect(rev).toMatch(/\.quadro-ficha > \.quadro-ficha-retrato \{[^}]*grid-row: 1 \/ span 3;/);
  });
  it("cada pet vira um cartão de uma coluna, todo clicável, com os filtros numa faixa só", () => {
    expect(rev).toMatch(/\.cr-chips \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(rev).toMatch(/mask-image: linear-gradient/);
    expect(rev).toMatch(/\.cr-row\.pt \.cr-open::after \{\s*content: "";\s*position: absolute;\s*inset: 0;/);
    expect(rev).toMatch(/\.cr-row\.pt \{\s*position: relative;/);
  });
  it("o contador do filtro ativo usa a cor clara do rótulo", () => {
    expect(rev).toMatch(/\.cr-chip\.on b \{\s*color: inherit;/);
  });
});

describe("cachorro de porte pequeno (PET-130)", () => {
  it("tem rabo, orelhas caídas e não tem as orelhas pontudas de gato", () => {
    const { container } = render(<DogBySize turma="Pequenos" />);
    const caminhos = [...container.querySelectorAll("path")].map((p) => p.getAttribute("d") ?? "");
    expect(caminhos.some((d) => d.startsWith("M16 50 C3 49"))).toBe(true); // rabo enrolado
    expect(caminhos.some((d) => d.startsWith("M52 14 C43 16"))).toBe(true); // orelha caída
    expect(caminhos.some((d) => d.startsWith("M50 18 L51 3"))).toBe(false); // orelha pontuda de antes
    expect(caminhos.some((d) => d.startsWith("M64 12 L70 2"))).toBe(false);
  });
});

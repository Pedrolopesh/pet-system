import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rotuloDia } from "@/components/creche/Quadro";

const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");

describe("PET-156 · Hoje (A3 02 e 03, A4 03)", () => {
  it("celular: título do dia numa linha só e botões Quadro/Planta e Escrever no diário com texto", () => {
    const pl = src("styles/planta.css");
    expect(pl).toMatch(/\.quadro-pagina \.quadro-titulo h1 \{\s*font-size: clamp\(16px, 5\.2vw, 22px\);\s*line-height: 1\.25;\s*white-space: nowrap;/);
    expect(pl).toMatch(/\.quadro-visao-txt \{ display: inline; \}/);
    expect(pl).toMatch(/\.quadro-diario-txt \{ display: inline; white-space: nowrap; \}/);
    expect(pl).not.toMatch(/\.quadro-visao-txt \{ display: none; \}/);
    expect(pl).not.toMatch(/\.quadro-diario-txt \{\s*position: absolute/);
    const hoje = src("components/creche/Hoje.tsx");
    expect(hoje).toContain("Escrever no diário");
    expect(hoje).toContain('v === "quadro" ? "Quadro" : "Planta"');
  });

  it("computador: busca com o texto do desenho", () => {
    expect(src("components/creche/Hoje.tsx")).toContain('placeholder="Buscar pet ou tutor"');
  });

  it("computador: Já foi é linha do tempo com 'Serviço, hora'", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('className="quadro-linha-tempo"');
    expect(q).toContain("`${SERVICE_LABEL[s]}, ${p.departedAt}`");
    expect(src("styles/hoje-156.css")).toMatch(/\.quadro-linha-tempo::before/);
  });

  it("computador: ficha fixa na coluna da direita; a folha só abre fora do computador", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('data-testid="ficha-fixa"');
    expect(q).toContain("open={!!current && !desktop}");
    expect(q).toContain("(min-width: 1101px)");
    expect(src("styles/hoje-156.css")).toMatch(/\.quadro-ficha-lado \{ position: sticky;/);
  });

  it("Próximos dias com rótulos: '5 na creche', 'Creche fechada', '2 no hotel', 'Sem banho', '4 banhos'", () => {
    expect(rotuloDia("creche", true, 0)).toBe("Creche fechada");
    expect(rotuloDia("creche", false, 5)).toBe("5 na creche");
    expect(rotuloDia("hotel", false, 2)).toBe("2 no hotel");
    expect(rotuloDia("banho", false, 0)).toBe("Sem banho");
    expect(rotuloDia("banho", false, 1)).toBe("1 banho");
    expect(rotuloDia("banho", false, 4)).toBe("4 banhos");
  });

  it("Vacinas para renovar: no computador uma frase e o link; os cartões ficam para o celular", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('className="quadro-vac-resumo"');
    expect(src("styles/hoje-156.css")).toMatch(/\.quadro-vac-cartao \{ display: none; \}/);
    expect(src("styles/hoje-156.css")).toMatch(/\.quadro-vac-avisar \{ width: auto;/);
  });

  // Revisão de experiência
  it("uma ordem só: A caminho, Na porta, Na casa, Pronto para sair, Já foi, nas colunas e nos chips", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toMatch(/\{coluna\(cols\[0\]!\)\}\s*\{portaCol\}\s*\{coluna\(cols\[1\]!\)\}/);
    expect(q).toMatch(/cols\.slice\(0, 1\)[\s\S]*id: "porta"[\s\S]*cols\.slice\(1\)/);
  });

  it("celular: busca recolhida, Quadro/Planta na linha da busca e atalhos do diário e da rota na própria barra", () => {
    const css = src("styles/hoje-156.css");
    expect(css).toMatch(/"busca visao visao"/);
    expect(css).toMatch(/"diario diario diario"/);
    expect(css).toMatch(/\.quadro-pagina \.quadro-topo \.quadro-diarios \{\s*grid-area: diario;/);
    expect(css).not.toMatch(/\.quadro-diario \{\s*position: fixed;/);
    expect(src("components/creche/Hoje.tsx")).toContain('aria-label="Abrir a busca"');
    expect(src("components/creche/Hoje.tsx")).toContain("Escrever no diário");
  });

  it("computador: cabeçalho da coluna fica numa linha só, com o número ao lado do nome", () => {
    const css = src("styles/hoje-156.css");
    expect(css).toMatch(/\.quadro-col h2, \.quadro-col\.is-vazia h2 \{ display: flex; align-items: baseline; gap: 6px; white-space: nowrap;/);
    expect(css).toMatch(/\.quadro-col h2 small \{ display: inline; flex-shrink: 0; \}/);
  });

  it("serviço aparece uma vez: placa de grupo só para porte dentro da creche", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('g.service === "creche" && (g.key !== "sem" || turmasEmUso) && g.items.length >= 2');
  });

  it("a etiqueta de quem ficou desde ontem diz o que houve e não é vermelha", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain('if (col === "casa" && p.carriedOver) return { texto: baseLine(p, col), tom: "atencao" }');
    expect(q).toContain("`Desde ontem${");
  });

  it("computador: resumo do topo em uma linha, 7 dias em cartões com total, colunas vazias estreitas", () => {
    const css = src("styles/hoje-156.css");
    expect(css).toMatch(/\.quadro-titulo p \{ white-space: nowrap; \}/);
    expect(css).toMatch(/\.quadro-dias \{ grid-template-columns: repeat\(7, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.quadro-dia-card\.dia-vazio/);
    expect(src("components/creche/Quadro.tsx")).toContain('"Sem reservas"');
    expect(src("components/creche/Quadro.tsx")).toContain('minmax(128px, 1fr)');
  });

  it("vacinas: aviso com ícone, etiqueta '19 vencendo' e pets com ilustração", () => {
    const q = src("components/creche/Quadro.tsx");
    expect(q).toContain("{total} vencendo");
    expect(q).toContain('<Icon name="syringe"');
    expect(q).toContain('className="quadro-vac-pets"');
  });
});

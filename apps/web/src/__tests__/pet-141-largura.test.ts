import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = process.cwd();
const css = (f: string) => readFileSync(join(raiz, "src/styles", f), "utf8");
const bloco = (texto: string, inicio: string) => {
  const i = texto.indexOf(inicio);
  expect(i, `trecho "${inicio}" não encontrado`).toBeGreaterThanOrEqual(0);
  return texto.slice(i);
};

/** Toda rota de /app, /portal e /agendar. Rota nova entra aqui e precisa ser conferida em 320, 390, 402 e 430 px. */
const ROTAS_CONFERIDAS = [
  "/agendar",
  "/app",
  "/app/agenda",
  "/app/atendimento",
  "/app/avisos",
  "/app/calendario",
  "/app/clientes",
  "/app/clientes/ficha",
  "/app/clinica",
  "/app/clinica/pet",
  "/app/clinica/receita",
  "/app/configuracoes",
  "/app/diario",
  "/app/equipe",
  "/app/financeiro",
  "/app/hoje",
  "/app/instagram",
  "/app/marca",
  "/app/marketing",
  "/app/pacotes",
  "/app/pacotes-e-transporte",
  "/app/pedidos",
  "/app/permissoes",
  "/app/produtos",
  "/app/relatorios",
  "/app/relatorios/financeiro",
  "/app/servicos",
  "/app/vacinas",
  "/app/vagas",
  "/app/vagas-por-dia",
  "/app/vendas",
  "/app/vender",
  "/portal",
  "/portal/reservas",
];

describe("PET-141 · nenhuma tela passa da largura do celular", () => {
  it("o inventário de rotas bate com as pastas de /app, /portal e /agendar", () => {
    const achadas = ["app", "portal", "agendar"].flatMap((p) => {
      const lista: string[] = [];
      const anda = (dir: string, url: string) => {
        for (const nome of readdirSync(join(raiz, "src/app", dir))) {
          const caminho = join(raiz, "src/app", dir, nome);
          if (statSync(caminho).isDirectory()) anda(join(dir, nome), `${url}/${nome}`);
          else if (nome === "page.tsx") lista.push(url);
        }
      };
      anda(p, `/${p}`);
      return lista;
    });
    expect(achadas.sort()).toEqual([...ROTAS_CONFERIDAS].sort());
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
    expect(topo).toMatch(/\.shell \.topbar \.demo \{ flex: none; white-space: nowrap; \}/);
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

  it("Saldo de cada pet vira cartão de uma coluna, com rótulos e ação de 44 px", () => {
    const celular = css("celular.css");
    expect(celular).toMatch(/\.cr-row\.pk \{ grid-template-columns: minmax\(0, 1fr\);/);
    expect(celular).toMatch(/\.cr-row\.pk > span:nth-child\(2\)::before \{ content: "Pacote"; \}/);
    expect(celular).toMatch(/\.cr-row\.pk > span:nth-child\(3\)::before \{ content: "Saldo agora"; \}/);
    expect(celular).toMatch(/\.cr-row\.pk \.cr-link \{[^}]*min-height: 44px;/);
  });
});

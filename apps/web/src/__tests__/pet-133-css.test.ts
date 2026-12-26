import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-133 · regras de celular que valem de verdade", () => {
  it("abas do Hoje numa faixa só que rola, e nenhuma regra põe esmaecido ou seta por cima delas", () => {
    const planta = css("planta.css");
    const ultima = planta.lastIndexOf(".quadro-pagina .quadro-abas {");
    expect(planta.slice(ultima, ultima + 120)).toMatch(/flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(planta).not.toMatch(/\.quadro-abas::after/);
    const creche = css("creche.css");
    const bloco = creche.slice(creche.indexOf("Hoje no celular: Quadro e Planta"));
    expect(bloco.slice(0, bloco.indexOf(".quadro-aba {"))).not.toMatch(/mask-image/);
  });

  it("Entrar: os três botões têm o mesmo tamanho e o logo usa a mesma cor do tema nas duas larguras", () => {
    const login = readFileSync(join(process.cwd(), "src/components/auth/LoginForm.tsx"), "utf8");
    expect(login).toContain('className="btn lg ghost"');
    expect(css("creche.css")).toMatch(/\.auth \.logo b, \.auth \.logo\.light b \{ color: var\(--brand\); \}/);
  });

  it("Hoje: desktop e celular seguem a ordem A caminho, Na porta, Na casa, Pronto, Já foi", () => {
    const design = css("design.css");
    expect(design).toMatch(/\.quadro > \.quadro-lado \{ order: 2; \}/);
    const quadro = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(quadro).toContain('c === null ? "minmax(280px, 1.3fr)"');
  });

  it("o link Abrir de Pets e tutores cobre o cartão inteiro", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/\.cr-row\.pt \.cr-open \{[^}]*justify-self: stretch;[^}]*width: 100%;[^}]*height: 100%;/);
  });

  it("abas e tipo da área de reservas do tutor têm alvo de 44px", () => {
    const creche = css("creche.css");
    expect(creche).toMatch(/\.tq-tabs button \{ min-height: 44px;/);
    expect(creche).toMatch(/\.tq-kind button \{ min-height: 44px;/);
  });

  it("em Mensagens o nome do contato quebra linha no celular em vez de cortar", () => {
    const app = css("app.css");
    const bloco = app.slice(app.indexOf("Celular: o nome do contato quebra linha"));
    expect(bloco).toMatch(/\.support-item-head \{ flex-wrap: wrap; \}/);
    expect(bloco).toMatch(/white-space: normal;\s*overflow-wrap: anywhere;/);
  });
});

describe("PET-140 · cartões de Pets e tutores no celular", () => {
  it("o link Abrir sobreposto fica transparente mesmo com a regra de botão da creche, para não cobrir o nome do pet", () => {
    expect(css("planta.css")).toMatch(
      /\.shell\.creche \.cr-row\.pt \.cr-open,[^{]*\.cr-open:hover[^{]*\{[^}]*background: transparent;[^}]*border: 0;/,
    );
    expect(css("app.css")).toMatch(/\.shell\.creche \.btn\.ghost \{\s*background: var\(--surface\)/);
  });

  it("o nome do pet continua no cartão da lista", () => {
    const tsx = readFileSync(join(process.cwd(), "src/components/creche/PetsTutores.tsx"), "utf8");
    expect(tsx).toContain("<strong>{p.name}</strong>");
  });
});

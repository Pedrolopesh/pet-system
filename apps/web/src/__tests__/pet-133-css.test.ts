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

  it("Hoje: o computador segue o quadro A3 02 (Na porta agora na ponta direita) e o celular começa pela porta", () => {
    const design = css("design.css");
    expect(design).not.toMatch(/\.quadro > \.quadro-lado \{ order:/);
    const quadro = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    // PET-156: ordem única (porta em segundo) e a ficha fixa na ponta direita.
    expect(quadro).toContain('n === null ? "minmax(260px, 1.2fr)"');
  });

  it("o link Abrir de Pets e tutores cobre o cartão inteiro", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/\.cr-row\.pt \.cr-open::after \{[^}]*position: absolute;\s*inset: 0;/);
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
  it("cartão compacto: seta › visível de 44 px, cartão todo clicável pelo ::after, rótulo na última visita", () => {
    const planta = css("planta.css");
    const ini = planta.indexOf("PET-140: cartão compacto");
    expect(ini).toBeGreaterThan(0);
    const bloco = planta.slice(ini, planta.indexOf(".cr-row.pt:focus-within", ini));
    expect(bloco).toMatch(/\.cr-open \{[^}]*min-height: 44px;/);
    expect(bloco).toMatch(/\.cr-open::before \{\s*content: "›";/);
    expect(bloco).toMatch(/\.cr-open::after \{\s*content: "";\s*position: absolute;\s*inset: 0;/);
    expect(bloco).not.toMatch(/\.cr-open \{[^}]*position:/);
    expect(bloco).not.toMatch(/color: transparent/);
    expect(bloco).toMatch(/span:nth-child\(5\)::before \{\s*content: "Última visita ";/);
    // PET-142: pet, tutor, selo da vacina, e na última linha o pacote e a última visita
    expect(bloco).toMatch(/span:nth-child\(4\) \{\s*grid-area: 3 \/ 1 \/ 4 \/ 3;/);
    expect(bloco).toMatch(/span:nth-child\(3\) \{\s*grid-area: 4 \/ 1;/);
    expect(bloco).toMatch(/span:nth-child\(5\) \{\s*grid-area: 4 \/ 2;/);
  });

  it("o nome do pet continua no cartão da lista", () => {
    const tsx = readFileSync(join(process.cwd(), "src/components/creche/PetsTutores.tsx"), "utf8");
    expect(tsx).toContain("<strong>{p.name}</strong>");
  });
});

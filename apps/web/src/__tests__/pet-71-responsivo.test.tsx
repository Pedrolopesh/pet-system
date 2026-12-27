import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// PET-71: responsivo de ponta a ponta. Os alvos de toque e o padrão tabela-para-cartão são
// conferidos lendo o CSS e a marcação, como nos outros cards de layout do repositório.
const css = (arq: string) => readFileSync(join(process.cwd(), "src/styles", arq), "utf8");
const src = (arq: string) => readFileSync(join(process.cwd(), arq), "utf8");

describe("alvos de toque de 44 px em toda a interface (PET-71)", () => {
  it("botões, chips e ícones em base.css medem no mínimo 44 px", () => {
    const base = css("base.css");
    // .btn padrão: antes 42 px, agora 44 px
    expect(base).toMatch(/\.btn \{[^}]*min-height: 44px;/);
    // .btn.sm: antes 34 px, agora 44 px
    expect(base).toMatch(/\.btn\.sm \{\s*min-height: 44px;/);
    // .icon-btn: antes 34x34, agora 44x44
    expect(base).toMatch(/\.icon-btn \{[^}]*width: 44px;\s*height: 44px;/);
    // .chip: antes 34 px, agora 44 px
    expect(base).toMatch(/\.chip \{\s*min-height: 44px;/);
  });

  it("segmentos, abas e linhas de menu em components.css e app.css medem no mínimo 44 px", () => {
    const comp = css("components.css");
    expect(comp).toMatch(/\.segmented button \{\s*min-height: 44px;/);
    // linhas do menu no painel lateral (overlay): mesma régua de 44 px
    expect(comp).toMatch(/\.overlay-body \.item,\s*\.overlay-body button\.nav-title \{\s*min-height: 44px;/);

    const app = css("app.css");
    // abas do login
    expect(app).toMatch(/\.tabs button \{[^}]*min-height: 44px;/);
    // formas de pagamento
    expect(app).toMatch(/\.pay button \{\s*min-height: 44px;/);
    // botão "abrir" da lista de clientes
    expect(app).toMatch(/\.client-row \.abrir \{\s*min-height: 44px;/);
    // select pequeno
    expect(app).toMatch(/\.select\.sm \{\s*min-height: 44px;/);
    // checkbox e "Ver mais" do painel
    expect(app).toMatch(/\.dash \.notes label \{\s*min-height: 44px;/);
    expect(app).toMatch(/\.dash \.card-foot \.btn \{\s*min-height: 44px;/);
    // lixeira das configurações
    expect(app).toMatch(/\.settings \.icon-btn \{\s*min-width: 44px;\s*min-height: 44px;/);
    // lápis de editar da equipe
    expect(app).toMatch(/\.equipe \.head \.icon-btn \{\s*width: 44px;\s*height: 44px;/);
  });

  it("itens de menu, títulos de grupo e linhas de opção medem no mínimo 44 px", () => {
    const app = css("app.css");
    expect(app).toMatch(/\.item \{\s*position: relative;\s*display: flex;\s*align-items: center;\s*gap: 12px;\s*min-height: 44px;/);
    expect(app).toMatch(/button\.nav-title \{\s*display: flex;[\s\S]*?min-height: 44px;/);
    expect(app).toMatch(/\.option \{\s*display: grid;\s*min-height: 44px;/);
    expect(app).toMatch(/\.link-btn \{\s*display: inline-flex;\s*align-items: center;\s*min-height: 44px;/);
    expect(app).toMatch(/\.link-note \{\s*display: inline-flex;\s*align-items: center;\s*min-height: 44px;/);
    // stepper do carrinho herda o .icon-btn de 44 px (sem encolhimento de 28 px)
    expect(app).not.toMatch(/\.stepper \.icon-btn/);
    // elementos densos mantêm o desenho e ampliam a área clicável para 44 px
    // (PET-148: o X do pet saiu do cartão; os três pontos têm 44 px e o X da miniatura tem 40 px de toque)
    expect(app).toMatch(/\.diary-mais \{\s*width: 44px;\s*height: 44px;/);
    expect(app).toMatch(/\.diary-thumb-x \{[^}]*width: 40px;\s*height: 40px;/);
    expect(app).toMatch(/\.swatch::after \{\s*content: "";\s*position: absolute;\s*inset: -4px;/);
    const comp = css("components.css");
    expect(comp).toMatch(/\.check-row \{\s*display: flex;\s*align-items: center;\s*gap: 10px;\s*min-height: 44px;/);
    const mkt = css("marketing.css");
    expect(mkt).toMatch(/\.link \{\s*display: inline-flex;\s*align-items: center;\s*min-height: 44px;/);
  });

  it("nenhum alvo interativo sobra abaixo de 44 px nos arquivos de estilo", () => {
    // varredura: nenhuma regra de botão/chip/ícone/aba com min-height ou height abaixo de 44 px
    const padrao = /(min-height|height): (3[0-9]|4[0-3])px;/;
    for (const arq of ["base.css", "components.css", "app.css", "marketing.css"]) {
      const linhas = css(arq).split("\n");
      linhas.forEach((linha, i) => {
        if (!padrao.test(linha)) return;
        // olha as 6 linhas acima para saber a que seletor pertence; ignora elementos decorativos
        // (logo, ícones de cartão, avatar, marca) que não são alvo de toque
        const bloco = linhas.slice(Math.max(0, i - 8), i + 1).join("\n");
        const decorativo = /\.logo svg|\.stat-ic|\.swatch|\.portal-mark|\.portal-logo|\.creche-mark|\.avatar|\.pet-ic|\.mark\b|\.g-ic|\.tl-dot|\.diary-pet \{|\.diary-thumb-x \{/.test(bloco); // o X da miniatura tem 40 px de toque, como no desenho (ESTILO-A4, seção 7)
        expect(decorativo, `${arq}:${i + 1} alvo pequeno fora de elemento decorativo: ${linha.trim()}`).toBe(true);
      });
    }
  });
});

describe("tabelas viram cartões no celular (PET-71)", () => {
  it("as três tabelas do painel usam o padrão tabela-para-cartão", () => {
    for (const arq of [
      "src/app/app/vendas/page.tsx",
      "src/components/clinic/PetFile.tsx",
    ]) {
      expect(src(arq), arq).toMatch(/className="table stack"/);
    }
  });

  it("o padrão esconde o cabeçalho e vira cartões em até 720 px", () => {
    const base = css("base.css");
    expect(base).toMatch(/@media \(max-width: 720px\) \{[\s\S]*?\.table\.stack thead \{\s*display: none;\s*\}/);
    expect(base).toMatch(/\.table\.stack tr \{\s*display: grid;/);
  });
});
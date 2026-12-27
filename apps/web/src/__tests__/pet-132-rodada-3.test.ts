import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lerSrc = (arquivo: string) => readFileSync(join(process.cwd(), "src", arquivo), "utf8");

describe("PET-132: responsivo, rodada 3", () => {
  it("o cartão de produto do caixa cabe no botão (coluna com minmax(0, 1fr) e texto que quebra)", () => {
    const css = lerSrc("styles/design.css");
    const bloco = css.slice(css.indexOf("PET-132: cartão de produto no caixa"));
    expect(bloco).toMatch(/\.tile \{\s*grid-template-columns: minmax\(0, 1fr\);/);
    expect(bloco).toContain("overflow-wrap: anywhere");
  });

  it("as setas do mês têm alvo de 44 px", () => {
    expect(lerSrc("styles/design.css")).toMatch(/\.cal-bar \.btn\.sm \{\s*min-width: 44px;\s*min-height: 44px;/);
  });

  it("Equipe: nome só com espaços pede o nome em português, sem chamar a API", () => {
    const src = lerSrc("app/app/equipe/page.tsx");
    expect(src).toContain('setError("Preencha o nome do profissional.")');
    expect(src).toContain("employeesApi.create({ ...form, name })");
  });

  it("Serviços e pacotes: validade com letra e pacote sem diárias são recusados com a instrução", () => {
    const src = lerSrc("components/creche/Servicos.tsx");
    expect(src).toContain("Preencha o nome do serviço.");
    expect(src).toContain('draft.billing === "pacote" && !draft.id && !validDays');
    expect(src).toContain("Informe quantas diárias tem o pacote");
  });

  it("Marca: avisa que Barra e Destaque seguem a Ação e mostra erro no código de cor inválido", () => {
    const src = lerSrc("components/app/BrandSettingsCard.tsx");
    expect(src).toContain("seguem a Ação até você escolher outra cor");
    expect(src).toContain("Código de cor inválido");
  });

  it("Ficha: o cabeçalho quebra linha e o Registrar entrada ocupa a largura no celular", () => {
    const css = lerSrc("styles/design.css");
    expect(css).toMatch(/\.cr-ficha-head \{ flex-wrap: wrap; min-width: 0; \}/);
    expect(css).toMatch(/\.cr-ficha-actions \.btn \{ width: 100%; min-height: 44px;/);
  });

  it("Vacina: data de aplicação no futuro é recusada com a instrução, e o campo limita em hoje", () => {
    const src = lerSrc("components/creche/FichaPet.tsx");
    expect(src).toContain('applied > today');
    expect(src).toContain("max={today}");
    expect(src).toContain("A data de aplicação não pode ser no futuro");
  });

  it("Pets e tutores: filtro sem resultado diz o que está certo, e o selo de vacina cabe na coluna", () => {
    const src = lerSrc("components/creche/PetsTutores.tsx");
    expect(src).toContain("Nenhuma vacina vencida");
    expect(src).toContain("Nenhuma vacina vence nos próximos 30 dias");
    expect(lerSrc("styles/design.css")).toContain(".cr-row.pt .cr-pill { white-space: normal; max-width: 100%;");
  });

  it("Hoje no celular: colunas numa fileira que rola, diário e Quadro/Planta na linha da busca", () => {
    const css = lerSrc("styles/planta.css");
    const bloco = css.slice(css.indexOf("PET-132 (quadro 03 do ESTILO-A3)"));
    // PET-156: com o texto escrito, Quadro/Planta e o diário ganham uma linha cada.
    expect(bloco).toContain('"visao visao visao"');
    expect(bloco).toContain('"diario diario diario"');
    expect(bloco).toMatch(/\.quadro-pagina \.quadro-abas \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(bloco).not.toContain('.quadro-pagina .quadro-abas::after');
    expect(lerSrc("components/creche/Hoje.tsx")).toContain('aria-label="Escrever no diário"');
  });

  it("Entrar por código: antes do envio o texto não diz que o código já foi enviado", () => {
    const login = lerSrc("components/auth/LoginForm.tsx");
    expect(login).toContain("toque em Enviar código");
    expect(lerSrc("components/portal/TutorLogin.tsx")).toContain("Ao tocar em Receber código");
  });
});

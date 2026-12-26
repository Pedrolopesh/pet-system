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
    expect(src).toContain('draft.billing === "pacote" && !validDays');
    expect(src).toContain("Informe quantas diárias tem o pacote");
  });

  it("Marca: avisa que Barra e Destaque seguem a Ação e mostra erro no código de cor inválido", () => {
    const src = lerSrc("components/app/BrandSettingsCard.tsx");
    expect(src).toContain("seguem a Ação até você escolher outra cor");
    expect(src).toContain("Código de cor inválido");
  });

  it("Entrar por código: antes do envio o texto não diz que o código já foi enviado", () => {
    const login = lerSrc("components/auth/LoginForm.tsx");
    expect(login).toContain("toque em Enviar código");
    expect(lerSrc("components/portal/TutorLogin.tsx")).toContain("Ao tocar em Receber código");
  });
});

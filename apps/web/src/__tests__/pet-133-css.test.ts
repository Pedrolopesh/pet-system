import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-133 · regras de celular que valem de verdade", () => {
  it("abas do Hoje quebram linha e nenhuma regra põe esmaecido ou seta por cima delas", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/\.quadro-pagina \.quadro-abas \{\s*flex-wrap: wrap;\s*overflow: visible;/);
    expect(planta).not.toMatch(/\.quadro-abas::after/);
    const creche = css("creche.css");
    const bloco = creche.slice(creche.indexOf("Hoje no celular: Quadro e Planta"));
    expect(bloco.slice(0, bloco.indexOf(".quadro-aba {"))).not.toMatch(/mask-image/);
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

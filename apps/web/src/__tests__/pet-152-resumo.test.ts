import { describe, expect, it } from "vitest";
import { agrupar, formatar } from "../../e2e/resumo";

const msg = (cabecalho: string, ...achados: string[]) => [`Error: ${cabecalho}`, ...achados.map((a) => `- ${a}`), "", "Expected: []"].join("\n");

describe("PET-152 · resumo das falhas no fim do log", () => {
  const mensagens = [
    msg("/app/financeiro em 320px:", 'toque: button.chip "7 dias" (80x32px, mínimo 40x40px)', 'toque: button.btn.ghost.sm "Exportar CSV" (140x32px, mínimo 40x40px)'),
    msg("/app/financeiro em 390px:", 'toque: button.chip "7 dias" (80x32px, mínimo 40x40px)'),
    msg("/app/financeiro em 1280px:", 'toque: button.chip "7 dias" (80x32px, mínimo 40x40px)'),
    msg("/app/agenda em 390px: tela de erro do Next"),
  ];

  it("cada tela, regra e elemento sai uma vez só, com as larguras onde falhou", () => {
    const grupos = agrupar(mensagens);
    expect(grupos).toHaveLength(2);
    const chip = grupos.find((g) => g.elemento.includes("chip"))!;
    expect([...chip.larguras]).toEqual([320, 390, 1280]);
    expect(chip.medida).toBe("80x32px, mínimo 40x40px");
  });

  it("a linha impressa traz tela, regra, elemento, larguras e medida", () => {
    const texto = formatar(agrupar(mensagens));
    expect(texto).toContain("RESUMO DAS FALHAS DE LAYOUT (2 distintas)");
    expect(texto).toContain('/app/financeiro | toque | button.chip "7 dias" | 320,390,1280px | 80x32px, mínimo 40x40px');
  });

  it("sem falha de medida não imprime nada", () => {
    expect(formatar(agrupar([]))).toBe("");
  });

  it("ignora o código de cor do terminal", () => {
    const colorida = "\u001b[31mError: /app/pedidos em 390px:\u001b[39m\n- toque: a \"x\" (1x1px, mínimo 40x40px)";
    expect(agrupar([colorida])).toHaveLength(1);
  });
});

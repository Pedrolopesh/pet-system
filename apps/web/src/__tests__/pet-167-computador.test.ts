import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");

describe("PET-167 · computador em Atendimento e Reservas", () => {
  const app = src("styles/app.css");
  const bloco = app.slice(app.indexOf("PET-167"));

  it("Atendimento: a lista de conversas é mais larga, só no computador", () => {
    expect(bloco).toMatch(/@media \(min-width: 901px\)/);
    expect(bloco).toMatch(/grid-template-columns: minmax\(340px, 30%\) minmax\(0, 1fr\)/);
  });

  it("Atendimento: o nome do tutor fica inteiro na primeira linha; pendentes e data descem", () => {
    expect(bloco).toMatch(/\.support-item-head \{ flex-wrap: wrap; \}/);
    expect(bloco).toMatch(/\.support-item-head strong \{ flex: 1 1 100%; overflow: visible; text-overflow: clip; white-space: normal;/);
  });

  it("Atendimento: no computador a conversa abre ao lado e há estado vazio", () => {
    const sup = src("components/app/SupportBoard.tsx");
    expect(sup).toContain('matchMedia("(min-width: 901px)")');
    expect(sup).toContain("list.find((c) => c.pending > 0) ?? list[0]");
    expect(sup).toContain("if (primeira) void open(primeira)");
    expect(sup).toContain('title="Escolha uma conversa"');
  });

  it("Reservas: a margem do título Dias fechados vale só no computador, sem mudar o celular", () => {
    const css = src("styles/creche.css");
    expect(css).toMatch(/\.rv-sub \{ margin: 28px 0 12px;/);
    expect(css).not.toMatch(/\.cr \.rv-sub, \.rv-sub/);
    expect(css).toMatch(/@media \(min-width: 901px\) \{\s*\.cr \.rv-sub \{ margin: 28px 0 12px; font-size: 20px; \}\s*\}/);
  });
});

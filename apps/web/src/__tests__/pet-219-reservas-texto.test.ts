import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-219 texto longo nos cartões de reserva", () => {
  const app = css("app.css");
  const card = css("card-servico.css");

  it("cartão do tutor: bloco de texto encolhe na grade e quebra dentro da borda", () => {
    expect(app).toMatch(/\.tutor-appt \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto auto;/);
    expect(app).toMatch(/@media[^{]*\{[\s\S]*?\.tutor-appt \{\s*grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(app).toMatch(/\.tutor-appt strong,\s*\.tutor-appt small \{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/);
  });

  it("selo de status e Cancelar não encolhem", () => {
    expect(app).toMatch(/\.tutor-appt > \.badge,\s*\.tutor-appt > \.btn \{[^}]*flex: none;[^}]*white-space: nowrap;/);
    expect(card).toMatch(/\.cr-card > header > \.cr-pill \{\s*flex: none;/);
  });

  it("cartão com serviço do tutor quebra linha em vez de cortar", () => {
    expect(card).toMatch(/\.tutor-card \.cs-nome,\s*\.tutor-card \.cs-situacao,\s*\.tutor-card \.cs-nota \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/);
  });

  it("título das reservas e linhas da fila da creche quebram dentro do cartão", () => {
    expect(card).toMatch(/\.cr-card > header > h3 \{\s*min-width: 0;\s*overflow-wrap: anywhere;/);
    expect(card).toMatch(/\.tq-prices li > span \{\s*min-width: 0;\s*overflow-wrap: anywhere;/);
  });
});

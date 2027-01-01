import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = process.cwd();
const design = readFileSync(join(raiz, "src/styles/design.css"), "utf8");
const hoje156 = readFileSync(join(raiz, "src/styles/hoje-156.css"), "utf8");
const spec = readFileSync(join(raiz, "e2e/layout.spec.ts"), "utf8");
const fixtures = readFileSync(join(raiz, "e2e/fixtures.ts"), "utf8");

describe("PET-267 chips de Próximos dias no celular", () => {
  const ini = design.indexOf("PET-267");
  const bloco = design.slice(ini, design.indexOf("\n}\n", ini));

  it("a regra nova vale só até 1100 px: o computador segue o PET-24 01 (hoje-156.css)", () => {
    expect(ini).toBeGreaterThan(-1);
    expect(design.slice(ini)).toMatch(/@media \(max-width: 1100px\) \{\s*\.quadro-dia-chip \{/);
    expect(hoje156).toMatch(/\.quadro-dia-chip \.quadro-dia-numero \{ display: none; \}/);
    expect(hoje156).toMatch(/\.quadro-dia-chip \.quadro-dia-rotulo \{ display: inline; font-size: 14px; overflow-wrap: anywhere; \}/);
  });

  it("número e rótulo quebram dentro do chip, sem esconder nada e sem fonte abaixo de 14 px", () => {
    const b = design.slice(ini);
    expect(b).toMatch(/\.quadro-dia-chip \{[^}]*overflow: visible;/);
    expect(b).toMatch(/\.quadro-dia-chip b \{[^}]*font-size: clamp\(16px, 5\.2vw, 20px\);[^}]*overflow-wrap: anywhere;/);
    expect(b).toMatch(/\.quadro-dia-chip small \{[^}]*overflow-wrap: anywhere;/);
    expect(bloco).not.toMatch(/text-overflow: ellipsis|overflow: hidden/);
  });

  it("o medir confere os chips em 375 e 320 px e o roteiro do QA tem dias e o cartão 'Sem reserva'", () => {
    expect(spec).toMatch(/for \(const largura of \[375, 320\]\)/);
    expect(spec).toContain("chip de Próximos dias cortado na horizontal");
    expect(spec).toContain('.closest(".cs-forma, .prod-row, .prod-linha, .quadro-dia-chip")');
    expect(fixtures).toMatch(/nextDays: \[\s*\{/);
    expect(fixtures).toMatch(/noReservation: true/);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decidir } from "../../e2e/rodar.mjs";

const raiz = process.cwd();

describe("PET-152 · a medição de layout roda só no CI", () => {
  it("no CI roda sempre; fora dele é pulada com aviso; PET_LAYOUT=1 força", () => {
    expect(decidir({ CI: "true" })).toMatchObject({ rodar: true });
    expect(decidir({})).toMatchObject({ rodar: false });
    expect(decidir({}).motivo).toMatch(/PULADA/);
    expect(decidir({ PET_LAYOUT: "1" })).toMatchObject({ rodar: true });
  });

  it("rolagem lateral só vale se o ancestral rola de verdade (scrollWidth > clientWidth)", () => {
    const spec = readFileSync(join(raiz, "e2e/layout.spec.ts"), "utf8");
    expect(spec).toMatch(/a\.scrollWidth > a\.clientWidth \+ 1/);
  });

  it("a regra de toque não tem a exceção de área de rolagem", () => {
    const spec = readFileSync(join(raiz, "e2e/layout.spec.ts"), "utf8");
    const linha = spec.split("\n").find((l) => l.includes("alvo(el) &&"));
    expect(linha).toBeDefined();
    expect(linha).not.toContain("emRolagem");
  });

  it("há prova com gaveta aberta e com faixa que rola de lado", () => {
    const spec = readFileSync(join(raiz, "e2e/layout.spec.ts"), "utf8");
    expect(spec).toContain("dentro de uma gaveta aberta, elemento largo e botão pequeno também falham");
    expect(spec).toContain("faixa que rola de lado");
  });

  it("o script test do web chama a medição e o CI usa o Chrome do runner", () => {
    const pkg = JSON.parse(readFileSync(join(raiz, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts.test).toBe("vitest run && node e2e/rodar.mjs");
    expect(readFileSync(join(raiz, "playwright.config.ts"), "utf8")).toMatch(/process\.env\.CI \? \{ channel: "chrome" \}/);
  });
});

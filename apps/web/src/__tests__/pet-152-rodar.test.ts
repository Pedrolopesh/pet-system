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

  it("o script test do web chama a medição e o CI usa o Chrome do runner", () => {
    const pkg = JSON.parse(readFileSync(join(raiz, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts.test).toBe("vitest run && node e2e/rodar.mjs");
    expect(readFileSync(join(raiz, "playwright.config.ts"), "utf8")).toMatch(/process\.env\.CI \? \{ channel: "chrome" \}/);
  });
});

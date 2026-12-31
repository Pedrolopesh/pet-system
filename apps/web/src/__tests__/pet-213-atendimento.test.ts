import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");

describe("PET-213 · Atendimento: nome e data na 1ª linha, e-mail sozinho na 2ª", () => {
  it("o cabeçalho tem nome e data, e o e-mail vem logo depois, sem a etiqueta de pendentes", () => {
    const sup = ler("components/app/SupportBoard.tsx");
    const head = sup.slice(sup.indexOf("support-item-head"), sup.indexOf("support-item-email"));
    expect(head).toContain("<strong>");
    expect(head).toContain("support-item-when");
    expect(head).not.toContain("badge");
  });

  it("o CSS mantém o cabeçalho em uma linha e corta o e-mail longo com reticências", () => {
    const css = ler("styles/app.css");
    expect(css).toMatch(/\.support-item-email \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/);
    expect(css).not.toMatch(/\.support-item-head \{ flex-wrap: wrap; \}/);
    expect(css).not.toMatch(/\.support-item-head \{\s*flex-wrap: wrap;\s*\}/);
  });
});

import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { GuideTag } from "@/components/design";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-122 · revisão de experiência", () => {
  it("o banho é um selo neutro à parte do selo de vacina vencida", () => {
    render(<GuideTag name="Belinha" line="Vacina vencida" note="Banho 13h35" alert tone="perigo" />);
    const vacina = screen.getByText("Vacina vencida");
    const banho = screen.getByText("Banho 13h35");
    expect(vacina.className).toContain("guide-tag-line");
    expect(banho.className).toContain("guide-tag-note");
    expect(vacina.textContent).not.toContain("Banho");
    expect(css("design.css")).toMatch(/\.quadro \.guide-tag-note \{[^}]*white-space: nowrap/);
  });

  it("no celular o seletor mostra o nome (PET-131) em linha própria e as abas rolam numa linha", () => {
    const c = css("planta.css");
    expect(c).toMatch(/"visao visao visao visao"\s*"diario diario diario diario"/);
    expect(c).toMatch(/\.quadro-visao-txt \{\s*display: inline/);
    expect(c).toMatch(/\.quadro-abas \{\s*flex-wrap: nowrap;\s*overflow-x: auto/);
  });

  it("a Planta abre por endereço (?visao=planta) e a escolha vai para o endereço", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Hoje.tsx"), "utf8");
    expect(src).toContain('searchParams.get("visao") === "planta"');
    expect(src).toContain('url.searchParams.set("visao", "planta")');
    expect(src).toContain("window.history.replaceState");
  });
});

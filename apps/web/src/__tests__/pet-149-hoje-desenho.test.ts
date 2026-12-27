import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resumo } from "@/components/creche/Hoje";
import { menuFor } from "@/lib/menu";

const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");
const dia = (now: string, present: number, slots: number | null, hotel: number | null) =>
  ({
    isToday: true,
    now,
    present: Array.from({ length: present }),
    arrivals: [],
    departed: [],
    slots: { used: 14, limit: slots },
    boardingSlots: { used: 0, limit: hotel },
  }) as unknown as Parameters<typeof resumo>[0];

describe("PET-149 · Hoje no computador (ESTILO-A2 01 e A3 02)", () => {
  it("o texto do topo é o do quadro: 'Às 12h40, 14 na casa. Ainda cabem 6 na creche e 4 no hotel.'", () => {
    // 15h40 UTC = 12h40 em Brasília, em qualquer fuso do aparelho
    expect(resumo(dia("2026-12-24T15:40:00Z", 14, 20, 4))).toBe("Às 12h40, 14 na casa. Ainda cabem 6 na creche e 4 no hotel.");
    expect(resumo(dia("2026-12-24T15:40:00Z", 14, 20, null))).toBe("Às 12h40, 14 na casa. Ainda cabem 6 na creche.");
  });

  it("colunas na ordem do desenho: A caminho, Na casa, Pronto para sair, Já foi e, à direita, Na porta agora", () => {
    const q = src("components/creche/Quadro.tsx");
    const ordem = ["A caminho", "Na casa", "Pronto para sair", "Já foi"].map((t) => q.indexOf(`title: "${t}"`));
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    // PET-156: a mesma ordem do celular nas colunas; a ficha fixa vem depois delas.
    expect(q).toMatch(/\{coluna\(cols\[0\]!\)\}\s*\{portaCol\}\s*\{coluna\(cols\[1\]!\)\}/);
    expect(src("styles/design.css")).not.toMatch(/\.quadro > \.quadro-lado \{ order:/);
  });

  it("a van fica embaixo de Pronto para sair e Já foi no computador e segue a aba Na porta no celular", () => {
    const q = src("components/creche/Quadro.tsx");
    const saida = q.slice(q.indexOf('className="quadro-saida"'), q.indexOf('className="quadro-ficha-lado"'));
    expect(saida).toContain('"pronto"');
    expect(saida).toContain('"foi"');
    expect(saida).toContain("quadro-van");
    expect(q.slice(q.indexOf('className="quadro-ficha-lado"'))).not.toMatch(/<section className=\{?[`"]quadro-van/);
    const css = src("styles/design.css");
    expect(css).toMatch(/\.quadro-saida \{[^}]*grid-template-columns: subgrid;/);
    expect(css).toMatch(/\.quadro \.quadro-van:not\(\.is-active\)/);
  });

  it("etiqueta de alerta: ícone de aviso (nunca ×) e texto curto, em uma linha no computador", () => {
    expect(src("components/CardServico.tsx")).not.toMatch(/"close"/);
    expect(src("components/CardServico.tsx")).toContain('<Icon name="alert"');
    expect(src("styles/design.css")).toMatch(/\.cs-aviso \{ white-space: nowrap; \}/);
    expect(src("components/creche/Quadro.tsx")).toContain("`Na casa desde ontem${");
  });

  it("menu do topo: Hoje, Agenda, Reservas, Pets e tutores, Vendas, Mensagens e Gestão, os mesmos para todas as telas", () => {
    const m = src("lib/menu.ts");
    const labels = ["Hoje", "Agenda", "Reservas", "Pets e tutores", "Vendas", "Mensagens", "Gestão"];
    const pos = labels.map((l) => m.indexOf(`label: "${l}"`, m.indexOf("export const DESTINOS")));
    expect(pos.every((p) => p > 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(menuFor(["creche"], () => true).creche).toBe(true);
  });
});

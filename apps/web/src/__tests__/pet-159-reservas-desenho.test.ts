import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CalendarItem, DayOccupancy, QueueItem } from "@petsystem/contracts";
import { describe, expect, it } from "vitest";
import { confirmavel } from "@/components/creche/Pedidos";
import { ABAS_RESERVAS } from "@/components/creche/Reservas";
import { diaCurto, diaLongo, diasFechados, linhaDoDia } from "@/components/creche/ReservasVagas";
import { destOf } from "@/lib/menu";

const src = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");
const occ = (daycare: [number, number | null], boarding: [number, number | null], van: [number, number | null]) =>
  ({
    day: "2026-12-28",
    daycare: { used: daycare[0], limit: daycare[1] },
    boarding: { used: boarding[0], limit: boarding[1] },
    transport: { used: van[0], limit: van[1] },
    exception: null,
  }) as DayOccupancy;

describe("PET-159 · Reservas (ESTILO-A2 05, A3 04, A4 04)", () => {
  it("três abas na ordem do quadro: Pedidos, Vagas por dia e Calendário", () => {
    expect(ABAS_RESERVAS.map((a) => a.rotulo)).toEqual(["Pedidos", "Vagas por dia", "Calendário"]);
  });

  it("o destino Reservas abre a tela nova e as rotas antigas caem na mesma tela", () => {
    expect(destOf("/app/reservas/", true)).toBe("reservas");
    expect(src("components/app/AppShell.tsx")).toContain('"/app/reservas/"');
    expect(src("app/app/pedidos/page.tsx")).toContain('aba="pedidos"');
    expect(src("app/app/vagas-por-dia/page.tsx")).toContain('aba="vagas"');
    expect(src("app/app/calendario/page.tsx")).toContain('aba="calendario"');
  });

  it("no computador os pedidos ficam lado a lado com as vagas por dia", () => {
    const r = src("components/creche/Reservas.tsx");
    expect(r).toMatch(/<PedidosCreche key=\{versao\} fila \/>\s*<VagasDaSemana/);
    expect(src("styles/creche.css")).toMatch(/\.rv-colunas \{ display: grid; grid-template-columns: minmax\(0, 520px\) minmax\(0, 1fr\)/);
  });

  it("textos do quadro: fila, botão de confirmar todos, vagas, dias fechados e Fechar um dia", () => {
    const p = src("components/creche/Pedidos.tsx");
    for (const t of ["Pedidos para confirmar", "Um por um ou todos de uma vez.", "Só banho", "Tutor: ", "Confirmar"]) expect(p).toContain(t);
    expect(p).toMatch(/Confirmar \{ready\.length === 1 \? "o pedido" : `os \$\{ready\.length\} pedidos`\}/);
    const v = src("components/creche/ReservasVagas.tsx");
    for (const t of ["Vagas por dia", "Acima do limite, o encaixe só vale com a confirmação do dono ou gerente.", "Dias fechados", "Fechar um dia", "Van cheia"])
      expect(v).toContain(t);
  });

  it("dia na lista: 'Sex 25', '25 de dezembro' e a linha de cada recurso", () => {
    expect(diaCurto("2026-12-25")).toBe("Sex 25");
    expect(diaCurto("2026-12-27")).toBe("Dom 27");
    expect(diaLongo("2026-12-25")).toBe("25 de dezembro");
    const l = linhaDoDia(occ([7, 20], [1, 6], [3, 10]));
    expect(l.creche).toBe("7 na creche");
    expect(l.hotel).toBe("1 no hotel");
    expect(l.vanCheia).toBe(false);
    expect(linhaDoDia(occ([0, 0], [2, 6], [8, 8])).creche).toBe("Creche fechada");
    expect(linhaDoDia(occ([5, 20], [2, 6], [8, 8])).vanCheia).toBe(true);
  });

  it("dias fechados vêm dos dias sem creche do calendário, de hoje em diante, em ordem", () => {
    const it = (kind: CalendarItem["kind"], startDay: string, endDay: string | null): CalendarItem =>
      ({ id: startDay, kind, startDay, endDay, title: "Dia sem creche", description: null }) as CalendarItem;
    const r = diasFechados([it("sem_creche", "2026-12-27", null), it("evento", "2026-12-26", null), it("sem_creche", "2026-12-24", "2026-12-25")], "2026-12-25");
    expect(r.map((d) => d.day)).toEqual(["2026-12-25", "2026-12-27"]);
  });

  it("'Confirmar os N pedidos' só conta o que cabe e tem van", () => {
    const q = (o: Partial<QueueItem>) => ({ fits: true, vanIdaFull: false, vanVoltaFull: false, noVanDay: false, ...o }) as QueueItem;
    expect([q({}), q({ fits: false }), q({ vanIdaFull: true }), q({ noVanDay: true })].filter(confirmavel)).toHaveLength(1);
  });

  it("celular: abas em três colunas, sem estourar a largura, e a fila vira cartões completos", () => {
    const css = src("styles/creche.css");
    expect(css).toMatch(/@media \(max-width: 960px\) \{\s*\.rv-colunas \{ grid-template-columns: minmax\(0, 1fr\)/);
    expect(css).toContain(".rv-abas { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }");
    expect(css).toContain(".rv-dia { display: grid; grid-template-columns: 76px repeat(3, minmax(0, 1fr)) auto;");
    expect(src("components/creche/Reservas.tsx")).toMatch(/<div className="rv-embutido">\s*<PedidosCreche \/>/);
  });
});

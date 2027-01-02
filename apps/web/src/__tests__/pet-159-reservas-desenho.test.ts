import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CalendarItem, DayOccupancy, QueueItem } from "@petsystem/contracts";
import { describe, expect, it } from "vitest";
import { confirmavel } from "@/components/creche/Pedidos";
import { ABAS_RESERVAS } from "@/components/creche/Reservas";
import { diaCurto, diaLongo, diasFechados, linhaDoDia } from "@/components/creche/ReservasVagas";
import { destOf, menuFor, visibleNav } from "@/lib/menu";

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

  it("o item Reservas está no menu da creche: o topo e a barra de baixo não caem na Agenda de vagas", () => {
    const itens = visibleNav(["creche"], () => true).map((i) => i.href);
    expect(itens).toContain("/app/reservas/");
    // o AppShell só troca o destino por firstOf quando o padrão não está no menu
    expect(itens.find((h) => destOf(h, true) === "reservas")).toBe("/app/reservas/");
    const menu = menuFor(["creche"], () => true);
    expect([...menu.top, ...menu.groups.flatMap((g) => g.items)].map((i) => i.href)).toContain("/app/reservas/");
  });

  it("Serviços e pacotes saem de Reservas e a faixa de telas não repete as abas", () => {
    for (const h of ["/app/servicos/", "/app/pacotes-e-transporte/", "/app/pacotes/"]) expect(destOf(h, true)).toBe("gestao");
    expect(src("components/app/AppShell.tsx")).toContain('!(menu.creche && activeKey === "reservas")');
  });

  it("a aba Vagas por dia junta a agenda de vagas, a faixa começa em hoje e o cabeçalho tem só uma ação em destaque", () => {
    expect(src("components/creche/Reservas.tsx")).toMatch(/<VagasDaSemana today=\{today\} semana=\{false\} \/>\s*<VagasCreche \/>/);
    const v = src("components/creche/Vagas.tsx");
    expect(v).toContain("void loadWeek(hojeBr())");
    expect(v).toContain('className="btn ghost vg-hoje"');
    expect(v).toContain('className="cr-link vg-alterar"');
    expect(v).toContain("livres · ${d.used}/${d.limit}");
    expect(v).not.toContain("Próxima semana ›");
    expect(src("app/app/vagas/page.tsx")).toContain('aba="vagas"');
  });

  it("no computador o gerente ainda encaixa o pedido sem vaga (Encaixar, com a confirmação acima do limite)", () => {
    const p = src("components/creche/Pedidos.tsx");
    const fila = p.slice(p.indexOf("function FilaPedidos"));
    // Atendente e limite atingido: o botão aparece, mas bloqueado (PET-275).
    expect(fila).toMatch(/!it\.fits && \(\s*<button[^>]*disabled=\{busy === it\.id \|\| !it\.canOverbook \|\| !podeEncaixar\}\s*onClick=\{\(\) => onEncaixar\(it\)\}/);
    expect(p).toContain("crecheApi.confirmarPedido(it.id, true), \"Pedido encaixado acima do limite.\"");
  });

  it("as rotas antigas caem na mesma tela", () => {
    expect(destOf("/app/reservas/", true)).toBe("reservas");
    expect(src("app/app/pedidos/page.tsx")).toContain('aba="pedidos"');
    expect(src("app/app/vagas-por-dia/page.tsx")).toContain('aba="vagas" vista="dia"');
    expect(src("app/app/calendario/page.tsx")).toContain('aba="calendario"');
  });

  it("cada aba mostra uma seção por vez: as vagas por dia saem de Pedidos e ficam na aba Vagas por dia", () => {
    const r = src("components/creche/Reservas.tsx");
    expect(r).not.toContain("rv-colunas");
    expect(r).toMatch(/aba === "vagas" && \(\s*<div className="rv-embutido">\s*\{vista === "dia"/);
    expect(r.slice(r.indexOf('aba === "pedidos"'), r.indexOf('aba === "vagas"'))).not.toContain("VagasDaSemana");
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
    expect(linhaDoDia(occ([7, 20], [1, 6], [3, 10])).van).toBe("Van 3/10");
    expect(linhaDoDia(occ([7, 20], [1, 6], [0, null])).van).toBeNull();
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

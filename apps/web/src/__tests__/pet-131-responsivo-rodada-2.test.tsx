import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isPastDay, shortDayMonth, toDay } from "@/lib/dates";
import { Lugares } from "@/components/creche/Lugares";
import type { TurmasDay } from "@petsystem/contracts";

vi.mock("@/lib/api", () => ({ crecheApi: {} }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const css = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
const bloco = css.slice(css.indexOf("PET-131: responsivo"));

describe("datas e títulos (PET-131)", () => {
  it("o título do dia mostra o mês, não só o número", () => {
    expect(shortDayMonth("2026-12-25")).toMatch(/25.*dez/i);
    expect(shortDayMonth("2027-01-01")).toMatch(/1.*jan/i);
  });
  it("dia passado é detectado contra hoje", () => {
    expect(isPastDay("2020-01-01")).toBe(true);
    expect(isPastDay(toDay(new Date()))).toBe(false);
  });
});

describe("gavetas e janelas cabem na tela (PET-131)", () => {
  it("a gaveta nunca passa de 100% e empilha os campos no celular", () => {
    expect(bloco).toMatch(/\.cr-drawer \{ width: min\(460px, 100%\)/);
    expect(bloco).toMatch(/\.cr-drawer \{ width: 100%; \}/);
    expect(bloco).toMatch(/\.cr-drawer \.cr-two \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(bloco).toMatch(/\.cr-drawer-box > footer \.btn \{ flex: 1 1 100%; \}/);
  });
  it("Quadro e Planta mostram o nome escrito no celular", () => {
    expect(bloco).toMatch(/\.quadro-topo \.quadro-visao-txt \{ display: inline; \}/);
    expect(bloco).toMatch(/\.quadro-topo \{ grid-template-areas: "ant titulo titulo prox" "busca busca busca busca" "visao visao visao visao" "diario diario diario diario"; \}/);
  });
  it("a ficha do Hoje usa o CardServico com faixa de serviço", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src).toContain('tamanho="gaveta"');
    expect(src).toContain("quadro-ficha-corpo");
    expect(src).not.toContain("quadro-ficha-serv");
  });
  it("o termo não aceita data futura e pode ser corrigido", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src).toContain("max={today}");
    expect(src).toContain("Corrigir data");
    expect(src).toContain("Essa data ainda não chegou");
  });
});

describe("Lugares em outro dia (PET-131)", () => {
  const base: TurmasDay = {
    day: "2026-12-24",
    daycare: { used: 0, limit: null },
    turmas: [],
    semTurma: [],
    hotel: { used: 0, limit: null, pets: [] },
  };
  it("diz 'Ninguém nesse dia' quando o dia aberto não é hoje", () => {
    render(<Lugares data={base} onChanged={() => {}} />);
    expect(screen.getByText("Ninguém nesse dia")).toBeTruthy();
  });
  it("diz 'Ninguém hoje' no dia de hoje", () => {
    render(<Lugares data={{ ...base, day: toDay(new Date()) }} onChanged={() => {}} />);
    expect(screen.getByText("Ninguém hoje")).toBeTruthy();
  });
});

describe("cômodos (PET-131)", () => {
  it("o limite aparece no campo e o reset pede confirmação", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/PlantaConfig.tsx"), "utf8");
    expect(src).toContain("Até {MAX_ROOM_SLOTS} lugares");
    expect(src).toContain("Voltar ao modelo pronto?");
    expect(src).toContain("Manter meus cômodos");
    expect(src).toContain("setAskReset(true)");
  });
});

describe("Agenda: datas passadas e erro que some (PET-131)", () => {
  it("agendar e remarcar recusam dia passado com o campo nomeado", () => {
    const form = readFileSync(join(process.cwd(), "src/components/app/AppointmentForm.tsx"), "utf8");
    const detail = readFileSync(join(process.cwd(), "src/components/app/AppointmentDetail.tsx"), "utf8");
    expect(form).toContain("Esse dia já passou. Escolha hoje ou um dia à frente no campo Dia.");
    expect(detail).toContain("Esse dia já passou. Escolha hoje ou um dia à frente no campo Dia.");
    expect(form).toContain("onClick={() => (setPetId(p.id), setError(\"\"))}");
  });
  it("o aviso de agendado diz o dia e o subtítulo não é só do dia", () => {
    const board = readFileSync(join(process.cwd(), "src/components/app/AgendaBoard.tsx"), "utf8");
    expect(board).toContain("shortDayMonth(toDay(new Date(a.startsAt)))");
    const page = readFileSync(join(process.cwd(), "src/app/app/agenda/page.tsx"), "utf8");
    expect(page).not.toContain("Os atendimentos do dia");
  });
});

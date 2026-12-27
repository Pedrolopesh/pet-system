import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import { durationText, isPastDay, shortDayMonth, toDay } from "@/lib/dates";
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
  it("Quadro e Planta mostram o nome escrito no celular, na regra que vence (planta.css, importada por último)", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
    const ordem = ["creche.css", "design.css", "planta.css"].map((f) => layout.indexOf(f));
    expect(ordem.every((i) => i > -1)).toBe(true);
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    const planta = readFileSync(join(process.cwd(), "src/styles/planta.css"), "utf8");
    const ini = planta.indexOf("(PET-131)");
    expect(ini).toBeGreaterThan(-1);
    const trecho = planta.slice(ini, ini + 900);
    expect(trecho).toContain('"visao visao visao visao"');
    expect(trecho).toMatch(/\.quadro-visao \{[^}]*grid-template-columns: 1fr 1fr;/);
    expect(trecho).toMatch(/\.quadro-visao-txt \{\s*display: inline;/);
    expect(trecho).not.toContain("48px 48px");
  });
  it("a regra da ficha fica em planta.css, depois do design.css", () => {
    const planta = readFileSync(join(process.cwd(), "src/styles/planta.css"), "utf8");
    expect(planta).toMatch(/\.quadro-ficha \{ background: transparent; border: 0;[^}]*padding: 0;/);
  });
  it("a semana da Agenda deixa o nome do serviço quebrar linha", () => {
    const planta = readFileSync(join(process.cwd(), "src/styles/planta.css"), "utf8");
    expect(planta).toMatch(/\.cs\[data-tamanho="semana"\] \.cs-situacao \{ white-space: normal;/);
  });
  it("duração em horas e chip do dia com mês no agendamento online", () => {
    expect(durationText(540)).toBe("9 h");
    expect(durationText(300)).toBe("5 h");
    expect(durationText(90)).toBe("1 h 30");
    expect(durationText(40)).toBe("40 min");
    const flow = readFileSync(join(process.cwd(), "src/components/portal/BookingFlow.tsx"), "utf8");
    expect(flow).toContain("durationText(s.durationMinutes)");
    expect(flow).toContain("shortDayMonth(d)");
    expect(flow).not.toContain('split(" ")[0]');
  });
  it("a ficha do Hoje abre em folha, com nome e retrato no corpo", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src).toContain('import { Folha } from "./Folha";');
    expect(src).toContain("quadro-ficha-corpo");
    expect(src).toContain('className="ficha-pet"');
    expect(src).not.toContain('tamanho="gaveta"');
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
  it("com turmas vazias, 'Ninguém hoje' aparece uma vez só, não uma por turma", () => {
    const turmas = ["filhotes", "pequenos", "medios", "grandes"].map((turma) => ({
      turma: turma as TurmasDay["turmas"][number]["turma"],
      used: 0,
      limit: 5,
      pets: [],
    }));
    render(
      <Lugares
        data={{ ...base, day: toDay(new Date()), daycare: { used: 0, limit: 25 }, turmas }}
        onChanged={() => {}}
      />,
    );
    expect(screen.getAllByText("Ninguém hoje")).toHaveLength(1);
  });
});

describe("revisão de experiência (PET-131)", () => {
  const planta = readFileSync(join(process.cwd(), "src/styles/planta.css"), "utf8");
  it("a ocupação do dia vira uma linha que abre e fecha, com os números", () => {
    const base: TurmasDay = {
      day: toDay(new Date()),
      daycare: { used: 5, limit: 25 },
      turmas: [],
      semTurma: [],
      hotel: { used: 0, limit: null, pets: [] },
    };
    render(<Lugares data={base} onChanged={() => {}} />);
    const botao = screen.getByRole("button", { name: /Creche 5\/25 · Hotel 0/ });
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(botao);
    expect(screen.getByTestId("lugares").className).toContain("aberto");
    expect(planta).toMatch(/\.lugares:not\(\.aberto\) > :not\(\.lugares-resumo\) \{ display: none; \}/);
    expect(planta).toMatch(/\.lugares-resumo \{ display: none; \}/);
  });
  it("a placa do grupo alinha com os cartões, sem cobrir a fita", () => {
    expect(planta).toMatch(/\.quadro-grupo > \.turma-plate \{ margin-left: 28px;/);
  });
  it("'Já foi' sem hora diz 'saída sem horário' e a situação quebra linha na coluna", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src).toContain('"saída sem horário"');
    expect(planta).toMatch(/\.cs\[data-tamanho="coluna"\] \.cs-situacao \{ white-space: normal;/);
  });
  it("os blocos da Agenda têm altura para duas linhas e 4 px de respiro", () => {
    const board = readFileSync(join(process.cwd(), "src/components/app/AgendaBoard.tsx"), "utf8");
    expect(board).toMatch(/const CARD_MIN = 58;/);
    expect(board).toContain("(end - start) * px - 4");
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

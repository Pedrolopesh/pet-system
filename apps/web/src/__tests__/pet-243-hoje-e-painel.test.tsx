import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Hoje, HojePet } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: { user: { name: "Marina Lopes" } }, can: () => true }),
}));
vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ title, children }: { title: string; children?: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      {children}
    </header>
  ),
  useLayout: () => "creche",
}));

const api = vi.hoisted(() => ({
  hoje: vi.fn(),
  busca: vi.fn(),
  ready: vi.fn(),
  undo: vi.fn(),
  setTerm: vi.fn(),
  setSize: vi.fn(),
  entryPrep: vi.fn(),
  exitPrep: vi.fn(),
  painel: vi.fn(),
  pets: vi.fn().mockResolvedValue({ items: [], total: 0 }),
}));
vi.mock("@/lib/api", () => ({
  crecheApi: api,
  agendaApi: {},
  clinicApi: {},
  noticesApi: {},
  notesApi: {},
  reportsApi: {},
}));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: "2027-03-10", days: 80 } as const;
const pet = (over: Partial<HojePet>): HojePet => ({
  appointmentId: "a",
  petId: "p",
  petName: "Pet",
  breed: "SRD",
  ageText: "2 anos",
  tutorName: "Ana Lima",
  time: "09:00",
  vaccine: vac,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: null,
  readyAt: null,
  departedAt: null,
  tutorPhone: "(11) 95555-0142",
  allergies: "",
  notes: "",
  belongings: "",
  termSignedOn: null,
  vaccineOverride: null,
  turma: "pequenos",
  weightKg: 6,
  size: null,
  ...over,
});

const base = (present: HojePet[]): Hoje => ({
  turmas: { day: "2026-12-24", daycare: { used: 1, limit: 9 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 5, pets: [] } },
  today: "2026-12-24",
  now: "2026-12-24T15:40:00.000Z",
  inside: 1,
  firstArrival: "08:00",
  lastArrival: null,
  expected: 0,
  nextExpected: null,
  slots: { used: 1, limit: 9 },
  boardingSlots: { used: 0, limit: 5 },
  vaccineProblems: { total: 0, expired: 0, soon: 0 },
  alert: null,
  arrivals: [],
  present,
  ready: [],
  departed: [],
  left: 0,
  nextDays: [],
  vaccinesToRenew: { total: 0, names: [] },
  isToday: true,
  van: null,
});

const semTermo = pet({ appointmentId: "a3", petId: "p3", petName: "Princesa Maria Clara", arrivedAt: "08:00" });
const nome = /^Princesa Maria Clara/;

beforeEach(() => {
  api.hoje.mockResolvedValue(base([semTermo]));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const abrirFicha = async () => {
  render(<HojeCreche />);
  fireEvent.click(await screen.findByRole("button", { name: nome }));
  return screen.getByRole("dialog", { name: "Ficha do pet" });
};

describe("PET-243: ficha mostra o efeito das ações sem recarregar", () => {
  it("Registrar data: a ficha continua aberta e mostra a nova data", async () => {
    api.setTerm.mockResolvedValue({});
    api.hoje.mockResolvedValueOnce(base([semTermo])).mockResolvedValue(base([{ ...semTermo, termSignedOn: "2026-12-02" }]));
    const ficha = await abrirFicha();
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar data" }));
    fireEvent.change(within(ficha).getByLabelText("Termo assinado em"), { target: { value: "2026-12-02" } });
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar termo" }));
    await waitFor(() => expect(api.setTerm).toHaveBeenCalledWith("p3", "2026-12-02"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Ficha do pet" })).toBeTruthy());
    const depois = screen.getByRole("dialog", { name: "Ficha do pet" });
    await waitFor(() => expect(within(depois).getAllByText("Termo assinado").length).toBeGreaterThan(0));
    await waitFor(() => expect(within(depois).getByText(/^em 02\/12/)).toBeTruthy());
    expect(within(depois).queryByLabelText("Termo assinado em")).toBeNull();
  });

  it("Registrar data com falha: avisa o erro e mantém o valor anterior", async () => {
    api.setTerm.mockRejectedValue(new Error("falhou"));
    const ficha = await abrirFicha();
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar data" }));
    fireEvent.change(within(ficha).getByLabelText("Termo assinado em"), { target: { value: "2026-12-02" } });
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar termo" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.any(String), "error"));
    expect(within(screen.getByRole("dialog", { name: "Ficha do pet" })).getByText("Termo sem assinatura")).toBeTruthy();
  });

  it("Trocar turma: a ficha continua aberta e mostra a nova turma", async () => {
    api.setSize.mockResolvedValue({ turma: "medios" });
    api.hoje.mockResolvedValueOnce(base([semTermo])).mockResolvedValue(base([{ ...semTermo, turma: "medios", size: "medio" }]));
    const ficha = await abrirFicha();
    fireEvent.click(within(ficha).getByRole("button", { name: "Trocar" }));
    const grupo = within(ficha).getByRole("group", { name: /Turma de Princesa/ });
    const select = within(grupo).getByRole("combobox");
    const opcoes = within(select).getAllByRole("option");
    fireEvent.change(select, { target: { value: (opcoes[2] as HTMLOptionElement).value } });
    fireEvent.click(within(grupo).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalled());
    const depois = await waitFor(() => screen.getByRole("dialog", { name: "Ficha do pet" }));
    await waitFor(() => expect(within(depois).getByRole("group", { name: /Turma de Princesa/ }).textContent).toMatch(/Turma:\s*Médios/i));
  });
});

describe("PET-243: cartões e campo de data", () => {
  it("'falta termo' é etiqueta de uma linha só", async () => {
    render(<HojeCreche />);
    const etiqueta = (await screen.findAllByText("falta termo"))[0]!.closest(".cs-aviso")!;
    expect(etiqueta.className).toContain("uma-linha");
    expect(css("pet-243.css")).toMatch(/\.cs-aviso\.uma-linha[^{]*\{[^}]*white-space: nowrap;/);
  });

  it("no celular, nome e situação quebram entre palavras, sem reticências e sem cortar palavra", () => {
    const c = css("pet-243.css");
    const bloco = c.slice(c.indexOf("@media (max-width: 720px)"));
    expect(bloco).toMatch(/\.quadro-col \.cs-nome,\s*\.quadro-col \.cs-situacao \{[^}]*white-space: normal;/);
    expect(bloco).toMatch(/text-overflow: clip;/);
    expect(bloco).toMatch(/overflow-wrap: break-word;/);
    expect(bloco).not.toMatch(/word-break: (break-all|break-word)/);
  });

  it("o campo de data ocupa as colunas do texto e o botão Registrar termo não é cortado", () => {
    const c = css("pet-243.css");
    expect(c).toMatch(/\.ficha-lista \.quadro-termo-linha \{[^}]*grid-column: 2 \/ -1;[^}]*flex-wrap: wrap;/);
    expect(c).toMatch(/\.quadro-termo-linha \.input \{[^}]*min-width: 0;/);
    expect(c).toMatch(/\.quadro-termo-linha \.btn \{[^}]*flex: none;[^}]*white-space: nowrap;/);
  });

  it("as cores vêm do tema da creche, sem cor fixa", () => {
    expect(css("pet-243.css")).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(/);
  });
});

describe("PET-243: entrada e saída", () => {
  it("fechar a janela de entrada sem confirmar não registra nada", async () => {
    api.hoje.mockResolvedValue({ ...base([]), arrivals: [pet({ appointmentId: "a1", petId: "p1", petName: "Kiko", termSignedOn: "2026-12-02" })] });
    api.entryPrep.mockResolvedValue({ petId: "p1", petName: "Kiko", vaccine: vac, termSignedOn: "2026-12-02", flags: [] });
    render(<HojeCreche />);
    const botoes = await screen.findAllByRole("button", { name: /Dar entrada|Registrar entrada/ });
    fireEvent.click(botoes[0]!);
    const dialog = await screen.findByRole("dialog", { name: /entrada/i });
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /entrada/i })).toBeNull());
    expect(api.ready).not.toHaveBeenCalled();
    expect(api.undo).not.toHaveBeenCalled();
  });
});

describe("PET-243: /app/ mostra o Painel da creche", () => {
  it("a raiz do app usa o PainelCreche e não o quadro do Hoje", () => {
    const src = readFileSync(join(process.cwd(), "src/app/app/page.tsx"), "utf8");
    expect(src).toMatch(/import \{ PainelCreche \} from "@\/components\/creche\/PainelCreche"/);
    expect(src).toMatch(/<PainelCreche \/>/);
    expect(src).not.toMatch(/HojeCreche/);
  });

  it("o painel tem os blocos do desenho: vagas, hotel, transporte, próximos 7 dias e Para resolver", async () => {
    api.painel.mockResolvedValue({
      today: "2026-12-24",
      daycare: { used: 4, limit: 20 },
      boarding: { used: 1, limit: 5 },
      transport: { available: true, pets: 2, seats: { used: 2, limit: 6 } },
      nextClosed: null,
      week: [],
      tasks: [],
      birthdays: [],
    });
    const { PainelCreche } = await import("@/components/creche/PainelCreche");
    render(<PainelCreche />);
    for (const t of ["Creche hoje", "Hotel hoje", "Transporte hoje", "Próximo dia fechado", "Próximos 7 dias", "Para resolver"]) {
      expect(await screen.findByText(t)).toBeTruthy();
    }
    expect(screen.getByText("Abrir calendário")).toBeTruthy();
    expect(screen.queryByText("Na casa")).toBeNull();
  });
});

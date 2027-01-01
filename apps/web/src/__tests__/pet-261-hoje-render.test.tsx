import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Hoje, HojePet } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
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
  termSignedOn: "2026-12-02",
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

const css = readFileSync(join(process.cwd(), "src/styles/pet-243.css"), "utf8");
const larguraOriginal = window.innerWidth;

const definirLargura = (w: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  window.matchMedia = ((q: string) => {
    const max = /max-width:\s*(\d+)px/.exec(q);
    return {
      matches: max ? w <= Number(max[1]) : false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
};

beforeEach(() => {
  api.hoje.mockResolvedValue(
    base([
      pet({ appointmentId: "a1", petId: "p1", petName: "Maria Antonieta Sou", arrivedAt: "08:00", noReservation: true, noBalance: true }),
      pet({ appointmentId: "a2", petId: "p2", petName: "Rex", arrivedAt: "08:10", noReservation: true }),
    ]),
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  definirLargura(larguraOriginal);
});

describe.each([320, 375])("PET-261: cartão do Hoje renderizado a %i px", (largura) => {
  it("nome inteiro em .cs-nome, selos inteiros em .cs-nota e botão em .cs-acao, no cartão de coluna", async () => {
    definirLargura(largura);
    render(<HojeCreche />);
    const nome = await screen.findByText("Maria Antonieta Sou");
    expect(nome.classList.contains("cs-nome")).toBe(true);
    expect(nome.textContent).toBe("Maria Antonieta Sou");

    const cartao = nome.closest<HTMLElement>('.cs[data-tamanho="coluna"]');
    expect(cartao).not.toBeNull();
    expect(cartao!.closest(".quadro-col")).not.toBeNull();

    const selo = cartao!.querySelector(".cs-nota");
    expect(selo?.textContent).toBe("Sem reserva · Sem saldo");
    expect(cartao!.querySelector(".cs-texto")?.contains(selo!)).toBe(true);
    expect(cartao!.querySelector(".cs-acao")).not.toBeNull();

    const curto = screen.getByText("Rex").closest<HTMLElement>('.cs[data-tamanho="coluna"]');
    expect(curto?.querySelector(".cs-nota")?.textContent).toBe("Sem reserva");
  });

  it("os seletores das regras novas alcançam o nome, o selo, o texto e o botão do cartão", async () => {
    definirLargura(largura);
    const { container } = render(<HojeCreche />);
    await screen.findByText("Maria Antonieta Sou");
    const seletores = [
      '.quadro-col .cs[data-tamanho="coluna"] .cs-nota',
      '.quadro-col .cs[data-tamanho="coluna"] .cs-texto',
      '.quadro-col .cs[data-tamanho="coluna"] .cs-corpo',
      '.quadro-col .cs[data-tamanho="coluna"] .cs-acao',
    ];
    for (const s of seletores) {
      expect(css).toContain(s);
      expect(container.querySelector(s), s).not.toBeNull();
    }
    expect(container.querySelector(".quadro-col .cs-nome")).not.toBeNull();
  });
});

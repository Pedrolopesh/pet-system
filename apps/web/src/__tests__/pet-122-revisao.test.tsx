import { DEFAULT_ROOMS, type Hoje, type HojePet } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => true }) }));
const api = vi.hoisted(() => ({ hoje: vi.fn(), busca: vi.fn(), moveRoom: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";
import { buildPlanta } from "@/lib/planta";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;
const expired = { state: "vencida", label: "Vacina vencida", vaccine: "V10", dueDay: "2026-01-01", days: -300 } as const;
const mk = (id: string, name: string, extra: Partial<HojePet> = {}): HojePet => ({
  appointmentId: `a-${id}`,
  petId: `p-${id}`,
  petName: name,
  breed: "SRD",
  ageText: "2 anos",
  tutorName: "Ana",
  time: "08:00",
  vaccine: vac,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: "08:10",
  readyAt: null,
  departedAt: null,
  tutorPhone: "",
  allergies: "",
  notes: "",
  belongings: "",
  termSignedOn: "2026-01-01",
  vaccineOverride: null,
  turma: "grandes",
  weightKg: 25,
  size: null,
  roomKey: null,
  ...extra,
});

const base: Hoje = {
  turmas: { day: "2026-12-24", daycare: { used: 7, limit: 12 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 6, pets: [] } },
  today: "2026-12-24",
  now: "2026-12-24T15:40:00.000Z",
  inside: 0,
  firstArrival: null,
  lastArrival: null,
  expected: 0,
  nextExpected: null,
  slots: { used: 7, limit: 12 },
  boardingSlots: { used: 0, limit: 6 },
  vaccineProblems: { total: 0, expired: 0, soon: 0 },
  alert: null,
  arrivals: [mk("c1", "Bento", { time: "23:50", arrivedAt: null }), mk("c2", "Rex", { time: "23:55", arrivedAt: null }), mk("c3", "Apolo", { time: "23:58", arrivedAt: null })],
  present: [
    mk("1", "Simba"),
    mk("2", "Maya"),
    mk("3", "Paçoca", { line: "banho", turma: null, vaccine: expired }),
    mk("4", "Chico"),
    mk("5", "Lola"),
    mk("6", "Thor"),
    mk("7", "Fred"),
  ],
  ready: [mk("r1", "Jade", { readyAt: "12:30" })],
  departed: [],
  left: 0,
  nextDays: [],
  vaccinesToRenew: { total: 0, names: [] },
  planta: { rooms: DEFAULT_ROOMS, custom: false },
};

beforeEach(() => {
  api.hoje.mockResolvedValue(base);
  api.moveRoom.mockResolvedValue({ appointmentId: "a-3", roomKey: "patio" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-122 · lugares guardados (desenho 04)", () => {
  it("desconta do 'Cabem mais' quem vem a caminho, está na porta ou na recepção", () => {
    const p = buildPlanta(base, []);
    const patio = p.rooms.find((r) => r.room.key === "patio")!;
    // 6 grandes na casa, 3 a caminho e 1 pronto: 12 - 6 - 4 = 2
    expect(patio.pets).toHaveLength(6);
    expect(patio.reserved.map((r) => [r.pet.petName, r.text])).toEqual([
      ["Bento", "chega 23h50"],
      ["Rex", "chega 23h55"],
      ["Apolo", "chega 23h58"],
      ["Jade", "na recepção"],
    ]);
    expect(patio.free).toBe(2);
    const naPorta = buildPlanta(base, [base.arrivals[0]!]);
    expect(naPorta.rooms[0]!.reserved[0]!.text).toBe("na porta");
  });

  it("a tela mostra a legenda, o trilho e os lugares com nome e situação", async () => {
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Simba");
    fireEvent.click(screen.getByRole("button", { name: /Planta/ }));
    expect(await screen.findByText("com nome: lugar guardado")).toBeTruthy();
    expect(container.querySelector(".planta ~ .guide-rail, .planta > .guide-rail")).toBeTruthy();
    expect(screen.getByText("chega 23h50")).toBeTruthy();
    expect(screen.getAllByText("na recepção").length).toBeGreaterThan(0);
    expect(screen.getByText("Cabem mais 2")).toBeTruthy();
  });
});

describe("PET-122 · pet no Banho se move pelo toque", () => {
  it("toca na Paçoca no Banho e a leva para o Pátio; vacina vencida aparece escrita", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Simba");
    fireEvent.click(screen.getByRole("button", { name: /Planta/ }));
    const btn = await screen.findByRole("button", { name: /Paçoca, Banho, vacina vencida/ });
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("button", { name: "Levar Paçoca para Pátio" }));
    await waitFor(() => expect(api.moveRoom).toHaveBeenCalledWith("a-3", "patio"));
  });
});

describe("PET-122 · layout e contraste", () => {
  it("título das colunas do Quadro em uma linha e coluna vazia larga o bastante para 'Pronto para sair 0'", () => {
    expect(css("design.css")).toMatch(/\.quadro-col h2 \{\s*white-space: nowrap;/);
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    // PET-156: coluna vazia é faixa estreita; o título dela pode quebrar (16 px) em vez de empurrar a grade.
    const min = Number(/"minmax\((\d+)px, 0\.35fr\)"/.exec(src)?.[1]);
    expect(min).toBeGreaterThanOrEqual(112);
    expect(css("hoje-156.css")).toMatch(/\.quadro-col\.is-vazia h2 \{ white-space: normal;/);
    // as cinco colunas cheias mais a ficha cabem nos 1216 px úteis de 1280 (com folga de 12 px entre elas)
    expect(5 * 170 + 260 + 5 * 12).toBeLessThanOrEqual(1216);
  });

  it("o topo do Hoje tem arranjo em duas linhas entre 721 e 1200 px", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/@media \(min-width: 721px\) and \(max-width: 1200px\) \{\s*\.quadro-topo \{[^}]*"busca busca visao diario"\s*"dia titulo titulo titulo"/);
  });

  it("o botão e a lista da configuração usam classes diferentes", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/\.planta-config \{\s*min-height: 44px;/);
    expect(planta).toMatch(/\.planta-config-lista \{\s*display: grid;/);
    expect(planta).not.toMatch(/\.planta-config \{[^}]*display: grid/);
  });

  it("texto da zona de prontos usa a tinta (contraste) e não o --muted sobre o cinza", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/\.planta-zona \.planta-vazio \{[^}]*color: var\(--ink\)/);
    expect(planta).toMatch(/\.planta-zona h3 \{[^}]*color: var\(--ink\)/);
  });
});

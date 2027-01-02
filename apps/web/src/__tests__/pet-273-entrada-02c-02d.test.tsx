import type { EntryPrep, Hoje, HojePet } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const api = vi.hoisted(() => ({
  hoje: vi.fn(),
  busca: vi.fn(),
  entryPrep: vi.fn(),
  entry: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;

const pet = (over: Partial<HojePet>): HojePet => ({
  appointmentId: "a",
  petId: "p",
  petName: "Pet",
  breed: "SRD",
  ageText: "2 anos",
  tutorName: "Ana Lima",
  time: "08:00",
  vaccine: vac,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: null,
  readyAt: null,
  departedAt: null,
  tutorPhone: "",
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

const data: Hoje = {
  turmas: { day: "2026-12-15", daycare: { used: 0, limit: 30 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 5, pets: [] } },
  today: "2026-12-15",
  now: "2026-12-15T10:00:00.000Z",
  inside: 0,
  firstArrival: "08:00",
  lastArrival: null,
  expected: 1,
  nextExpected: null,
  slots: { used: 23, limit: 30 },
  boardingSlots: { used: 0, limit: 5 },
  vaccineProblems: { total: 0, expired: 0, soon: 0 },
  alert: null,
  arrivals: [pet({ appointmentId: "a1", petId: "p1", petName: "Pingo", tutorName: "Helena Duarte", time: "08:00" })],
  present: [],
  ready: [],
  departed: [],
  left: 0,
  nextDays: [],
  vaccinesToRenew: { total: 0, names: [] },
  isToday: true,
  van: null,
};

const prep = (over: Partial<EntryPrep> = {}): EntryPrep => ({
  petId: "p1",
  appointmentId: null,
  pet: {
    name: "Pingo",
    breed: "Pug",
    line: "creche",
    tutorName: "Helena Duarte",
    tutorPhone: "(11) 98765-3012",
    summary: "Pug, macho, 2 anos · porte pequeno",
  },
  vaccine: vac,
  reserved: true,
  slots: { used: 23, limit: 30 },
  balance: null,
  bringers: [{ kind: "tutor", name: "Helena Duarte", label: "Tutor" }],
  suggestedTime: "07:50",
  blockExpiredVaccine: false,
  ...over,
});

async function abrir() {
  render(<HojeCreche />);
  fireEvent.click((await screen.findAllByRole("button", { name: /Dar entrada/ }))[0]!);
  return screen.findByRole("dialog", { name: "Registrar entrada" });
}

/** Pet sem reserva no dia: a equipe acha o pet na busca e toca nele. */
async function abrirSemReserva() {
  api.busca.mockResolvedValue([
    { petId: "p1", petName: "Pingo", breed: "Pug", tutorName: "Helena Duarte", appointmentId: null, state: "sem_reserva" },
  ]);
  render(<HojeCreche />);
  await screen.findAllByRole("button", { name: /Dar entrada/ });
  fireEvent.change(screen.getByLabelText("Buscar pet ou tutor"), { target: { value: "Pingo" } });
  fireEvent.click(await screen.findByRole("button", { name: /Pingo.*Pug/ }));
  return screen.findByRole("dialog", { name: "Registrar entrada" });
}

/** Posição de cada texto dentro da gaveta: a ordem do desenho. */
function ordem(gaveta: HTMLElement, textos: string[]) {
  const html = gaveta.textContent ?? "";
  const pos = textos.map((t) => html.indexOf(t));
  expect(pos.every((p) => p >= 0), `faltou algum destes textos: ${textos.join(" | ")}`).toBe(true);
  expect([...pos].sort((a, b) => a - b)).toEqual(pos);
}

beforeEach(() => {
  api.hoje.mockResolvedValue(data);
  api.busca.mockResolvedValue([]);
  api.entry.mockResolvedValue({ appointmentId: null, balanceBefore: null, balanceAfter: null, received: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-273 · 02c entrada sem reserva (PNG do PET-23)", () => {
  beforeEach(() => {
    api.entryPrep.mockResolvedValue(
      prep({
        reserved: false,
        balance: { available: 2, label: "Pacote", purchaseLabel: "4 diárias · dezembro" },
        dailyPrice: 9500,
      }),
    );
  });

  it("mostra os textos, os botões e a ordem do desenho", async () => {
    const gaveta = await abrirSemReserva();
    await within(gaveta).findByText("Pingo não tem reserva hoje");
    expect(within(gaveta).getByText("Pug, macho, 2 anos · porte pequeno")).toBeTruthy();
    expect(within(gaveta).getByText("Ele pode entrar se houver vaga livre no dia.")).toBeTruthy();
    expect(within(gaveta).getByText("Tem vaga: 7 livres hoje")).toBeTruthy();
    expect(within(gaveta).getByText(/^Com Pingo, ficam 6\./)).toBeTruthy();
    // Serviço de creche: as duas formas de contar a visita.
    expect(within(gaveta).getByText("Usar o pacote")).toBeTruthy();
    expect(within(gaveta).getByText("4 diárias · dezembro · saldo 2")).toBeTruthy();
    expect(within(gaveta).getByText("Diária avulsa")).toBeTruthy();
    expect(within(gaveta).getByText(/R\$\s?95,00, anotado para cobrar depois/)).toBeTruthy();
    expect(within(gaveta).getByText("Quem trouxe")).toBeTruthy();
    expect(within(gaveta).getByText("Horário de chegada")).toBeTruthy();
    expect(within(gaveta).getByText("Ao confirmar")).toBeTruthy();
    expect(within(gaveta).getByText("Vagas ocupadas hoje")).toBeTruthy();
    expect(within(gaveta).getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(within(gaveta).getByRole("button", { name: "Confirmar entrada do Pingo" })).toBeTruthy();
    expect(within(gaveta).queryByRole("link", { name: "Renovar pacote agora" })).toBeNull();
    ordem(gaveta, [
      "Pingo não tem reserva hoje",
      "Tem vaga: 7 livres hoje",
      "Como conta esta visita",
      "Quem trouxe",
      "Horário de chegada",
      "Ao confirmar",
    ]);
  });

  it("o aviso não bloqueia: confirmar registra a entrada sem reserva", async () => {
    const gaveta = await abrirSemReserva();
    fireEvent.click(await within(gaveta).findByRole("button", { name: "Confirmar entrada do Pingo" }));
    await waitFor(() => expect(api.entry).toHaveBeenCalledTimes(1));
    expect(api.entry.mock.calls[0]![0]).toMatchObject({ petId: "p1", appointmentId: null });
  });

  it("depois da entrada o cartão do Quadro mostra o selo 'Sem reserva'", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      arrivals: [],
      present: [pet({ appointmentId: "a9", petId: "p9", petName: "Pingo", arrivedAt: "07:50", noReservation: true })],
      inside: 1,
    });
    render(<HojeCreche />);
    expect(await screen.findByText("Sem reserva")).toBeTruthy();
  });
});

describe("PET-273 · 02d entrada sem saldo (PNG do PET-23)", () => {
  beforeEach(() => {
    api.entryPrep.mockResolvedValue(
      prep({
        petId: "p1",
        appointmentId: "a1",
        pet: {
          name: "Fred",
          breed: "Beagle",
          line: "creche",
          tutorName: "Carlos Melo",
          tutorPhone: "(11) 99301-7745",
          summary: "Beagle, macho, 2 anos · porte médio",
        },
        noBalance: true,
        lastPackTotal: 4,
        dailyPrice: 9500,
        bringers: [{ kind: "tutor", name: "Carlos Melo", label: "Tutor" }],
        suggestedTime: "07:22",
      }),
    );
  });

  it("mostra os textos, os botões e a ordem do desenho", async () => {
    const gaveta = await abrir();
    const aviso = await within(gaveta).findByTestId("aviso-02d");
    expect(within(aviso).getByText("Pacote sem saldo")).toBeTruthy();
    expect(within(aviso).getByText("As 4 diárias do pacote já foram usadas. Esta visita conta como diária avulsa.")).toBeTruthy();
    expect(within(gaveta).getByText("Beagle, macho, 2 anos · porte médio")).toBeTruthy();
    expect(within(gaveta).getByText("Pacote 4 diárias")).toBeTruthy();
    expect(within(gaveta).getByText("0 de 4 · sem saldo")).toBeTruthy();
    expect(within(gaveta).getByText("Esta visita")).toBeTruthy();
    expect(within(gaveta).getByText(/^Diária avulsa · R\$\s?95,00$/)).toBeTruthy();
    expect(within(gaveta).getByText("Ou renove agora com Carlos. Esta visita já sai do pacote novo.")).toBeTruthy();
    expect(within(gaveta).getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(within(gaveta).getByRole("button", { name: "Confirmar como diária avulsa" })).toBeTruthy();
    ordem(gaveta, ["Pacote sem saldo", "Quem trouxe", "Horário de chegada", "Ao confirmar", "Renovar pacote agora"]);
  });

  it("'Renovar pacote agora' leva a Pacotes, com o pet, e a entrada não trava", async () => {
    const gaveta = await abrir();
    const link = await within(gaveta).findByRole("link", { name: "Renovar pacote agora" });
    expect(link.getAttribute("href")).toMatch(/^\/app\/pacotes\/?\?pet=p1$/);
    fireEvent.click(within(gaveta).getByRole("button", { name: "Confirmar como diária avulsa" }));
    await waitFor(() => expect(api.entry).toHaveBeenCalledTimes(1));
    expect(api.entry.mock.calls[0]![0]).toMatchObject({ billing: "avulsa" });
  });

  it("depois da entrada o cartão do Quadro mostra o selo 'Sem saldo'", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      arrivals: [],
      present: [pet({ appointmentId: "a9", petId: "p9", petName: "Fred", arrivedAt: "07:22", noBalance: true })],
      inside: 1,
    });
    render(<HojeCreche />);
    expect(await screen.findByText("Sem saldo")).toBeTruthy();
  });
});

import type { VagasDayDetail, VagasWeek } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] },
    },
    can: () => true,
  }),
}));
const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));

const api = vi.hoisted(() => ({
  vagas: vi.fn(),
  vagasDay: vi.fn(),
  release: vi.fn(),
  reserve: vi.fn(),
  vagasPet: vi.fn(),
  busca: vi.fn(),
  addWait: vi.fn(),
  removeWait: vi.fn(),
  promote: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api, capacityApi: { setSettings: vi.fn() } }));

import { VagasCreche } from "@/components/creche/Vagas";

const vaccine = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;
const week: VagasWeek = {
  from: "2026-12-14",
  today: "2026-12-15",
  limit: 30,
  days: [
    { day: "2026-12-14", situation: "aberta", used: 27, limit: 30, waiting: 0, isToday: false, note: "", canOverbook: false },
    { day: "2026-12-15", situation: "aberta", used: 23, limit: 30, waiting: 0, isToday: true, note: "", canOverbook: false },
    { day: "2026-12-16", situation: "lotada", used: 30, limit: 30, waiting: 2, isToday: false, note: "", canOverbook: false },
    { day: "2026-12-20", situation: "fechada", used: 0, limit: 30, waiting: 0, isToday: false, note: "", canOverbook: false },
  ],
};
const detail: VagasDayDetail = {
  day: "2026-12-15",
  situation: "aberta",
  used: 23,
  limit: 30,
  total: 1,
  rows: [
    {
      appointmentId: "a1",
      petId: "p1",
      petName: "Thor",
      breed: "Golden",
      tutorName: "Lucas Andrade",
      packageLabel: "Pacote 8 · saldo 3",
      vaccine,
      kind: "Reserva fixa: ter, qua, sex",
      fixed: true,
      arrived: false,
    },
  ],
  waiting: [],
};

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => {
  api.vagas.mockResolvedValue(week);
  api.vagasDay.mockImplementation(async (day: string) => ({ ...detail, day }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Agenda de vagas (FigCraft PET-23, tela 04)", () => {
  it("mostra a semana com livres, lotado e fechado, e a lista do dia aberto (hoje)", async () => {
    render(<VagasCreche />);
    expect(await screen.findByText("Limite da creche: 30 pets por dia")).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    expect(within(tabs[0]!).getByText("3 livres · 27/30")).toBeTruthy();
    expect(within(tabs[1]!).getByText("Hoje")).toBeTruthy();
    expect(within(tabs[2]!).getByText("Lotado")).toBeTruthy();
    expect(within(tabs[2]!).getByText("2 na espera")).toBeTruthy();
    expect(within(tabs[3]!).getByText("Fechado")).toBeTruthy();
    expect(await screen.findByText("Reserva fixa: ter, qua, sex")).toBeTruthy();
    expect(screen.getByText("Pacote 8 · saldo 3")).toBeTruthy();
    expect(screen.getByText("Vacinas em dia")).toBeTruthy();
  });

  it("dia lotado mostra o aviso e quem é a primeira da espera", async () => {
    api.vagasDay.mockImplementation(async (day: string) => ({
      ...detail,
      day,
      situation: "lotada",
      used: 30,
      waiting: [
        {
          id: "w1",
          position: 1,
          petId: "p9",
          petName: "Paçoca",
          breed: "Shih-tzu",
          tutorName: "Bruna Teles",
          requestedAt: "2026-12-12T13:14:00Z",
          notified: false,
          next: true,
        },
      ],
    }));
    render(<VagasCreche />);
    fireEvent.click((await screen.findAllByRole("tab"))[2]!);
    expect(
      await screen.findByText(/Ao liberar uma vaga, a reserva é criada sozinha para a primeira da espera que ainda não tem diária \(Paçoca, da Bruna Teles\)/),
    ).toBeTruthy();
  });

  it("liberar vaga pede o motivo, chama a API e mostra o aviso ao terminar", async () => {
    api.release.mockResolvedValue({ appointmentId: "a1", notified: null });
    render(<VagasCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Liberar vaga" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Tutor avisou" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Liberar vaga" }));
    await waitFor(() =>
      expect(api.release).toHaveBeenCalledWith({ appointmentId: "a1", reason: "Tutor avisou", notify: false }),
    );
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Vaga liberada.", "ok"));
  });
});

vi.mock("@/components/creche/PetPicker", () => ({
  PetPicker: ({ onPick }: { onPick: (h: { petId: string }) => void }) => (
    <button type="button" onClick={() => onPick({ petId: "p1" })}>
      Escolher Thor
    </button>
  ),
}));

const fila = [
  { id: "w1", position: 1, petId: "p9", petName: "Paçoca", breed: "Shih-tzu", tutorName: "Bruna Teles", requestedAt: "2026-12-12T13:14:00Z", notified: false, next: true },
  { id: "w2", position: 2, petId: "p8", petName: "Bento", breed: "Pug", tutorName: "Marcos Paiva", requestedAt: "2026-12-12T14:00:00Z", notified: false, next: false },
];

describe("04b e 04d (PET-182)", () => {
  it("04b: dia lotado fica sem como reservar, mesmo com cliente e pet escolhidos", async () => {
    api.vagasPet.mockResolvedValue({ petId: "p1", petName: "Thor", breed: "Golden", tutorName: "Lucas Andrade", packageLabel: "Diária avulsa", plan: null, turmaFull: null });
    render(<VagasCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Reservar vaga" }));
    fireEvent.click(await screen.findByRole("button", { name: "Escolher Thor" }));
    fireEvent.click((await screen.findAllByRole("button", { name: /Lotado/ }))[0]!);
    const confirm = await screen.findByRole("button", { name: /Reservar quarta, 16\/12/ });
    await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(true));
    expect(api.reserve).not.toHaveBeenCalled();
  });

  async function openGive() {
    api.vagasDay.mockImplementation(async (day: string) => ({ ...detail, day, situation: "lotada", used: 30, waiting: fila }));
    render(<VagasCreche />);
    fireEvent.click((await screen.findAllByRole("tab"))[2]!);
    fireEvent.click(await screen.findByRole("button", { name: "Ver lista de espera" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Dar a vaga" }))[0]!);
    return await screen.findByTestId("vagas-livres");
  }

  it("04d: lista a fila em ordem, confirma com 'avisar o tutor' e chama a API com notify", async () => {
    api.promote.mockResolvedValue({ reserved: ["2026-12-16"], skipped: [], waitlisted: false });
    const info = await openGive();
    const dialog = info.closest("dialog") as HTMLElement;
    const nomes = within(dialog).getAllByRole("radio").map((r) => r.closest("label")?.textContent);
    expect(nomes[0]).toContain("1. Paçoca");
    expect(nomes[1]).toContain("2. Bento");
    expect((within(dialog).getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Dar a vaga para Paçoca" }));
    await waitFor(() => expect(api.promote).toHaveBeenCalledWith("w1", false, false, true));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Paçoca reservado/), "ok"));
  });

  it("04d: escolher outro da fila e desmarcar o aviso; sem vaga livre o diálogo fica aberto com o erro", async () => {
    api.promote.mockRejectedValue(new Error("O dia está lotado."));
    const info = await openGive();
    expect(info.textContent).toMatch(/Nenhuma vaga livre/);
    const dialog = info.closest("dialog") as HTMLElement;
    fireEvent.click(within(dialog).getAllByRole("radio")[1]!);
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Dar a vaga para Bento" }));
    await waitFor(() => expect(api.promote).toHaveBeenCalledWith("w2", false, false, false));
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(dialog.hasAttribute("open")).toBe(true);
  });
});

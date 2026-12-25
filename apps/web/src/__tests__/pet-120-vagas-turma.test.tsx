import type { VagasDayDetail, VagasWeek } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const api = vi.hoisted(() => ({
  vagas: vi.fn(),
  vagasDay: vi.fn(),
  reserve: vi.fn(),
  vagasPet: vi.fn(),
  busca: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api, capacityApi: { setSettings: vi.fn() } }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { VagasCreche } from "@/components/creche/Vagas";

// O dia está aberto (11 de 25 vagas), mas a turma do pet está cheia.
const week: VagasWeek = {
  from: "2026-12-15",
  today: "2026-12-15",
  limit: 25,
  days: [{ day: "2026-12-15", situation: "aberta", used: 14, limit: 25, waiting: 0, isToday: true, note: "", canOverbook: true }],
};
const detail: VagasDayDetail = { day: "2026-12-15", situation: "aberta", used: 14, limit: 25, total: 0, rows: [], waiting: [] };

beforeEach(() => {
  api.vagas.mockResolvedValue(week);
  api.vagasDay.mockResolvedValue(detail);
  api.busca.mockResolvedValue([{ petId: "p1", petName: "Bento", breed: "Labrador", tutorName: "Ana", vaccine: null }]);
  api.reserve.mockResolvedValue({ reserved: ["a1"], skipped: [], waitlisted: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function openDrawer(canOverbook: boolean) {
  api.vagasPet.mockResolvedValue({
    petId: "p1",
    petName: "Bento",
    breed: "Labrador",
    tutorName: "Ana",
    packageLabel: "Diária avulsa",
    plan: null,
    turmaFull: { turma: "grandes", used: 7, limit: 7, canOverbook },
  });
  render(<VagasCreche />);
  fireEvent.click(await screen.findByRole("button", { name: "Reservar vaga" }));
  fireEvent.change(await screen.findByPlaceholderText("Buscar pet ou tutor"), { target: { value: "Bento" } });
  fireEvent.click(await screen.findByText("Bento", {}, { timeout: 2000 }));
}

describe("PET-120 · Reservar vaga com a turma do pet cheia", () => {
  it("mostra a turma lotada, oferece encaixe e espera, e o encaixe é enviado", async () => {
    await openDrawer(true);
    expect(await screen.findByText("Turma Grandes lotada (7 de 7)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar encaixe" }));
    await waitFor(() => expect(api.reserve).toHaveBeenCalledWith(expect.objectContaining({ petId: "p1", confirmOverCapacity: true })));
  });

  it("sem teto para encaixar, só a espera", async () => {
    await openDrawer(false);
    await screen.findByText("Turma Grandes lotada (7 de 7)");
    expect(screen.queryByRole("button", { name: "Confirmar encaixe" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pôr na espera" }));
    await waitFor(() => expect(api.reserve).toHaveBeenCalledWith(expect.objectContaining({ waitlist: true })));
  });
});

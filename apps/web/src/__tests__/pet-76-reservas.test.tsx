import type { Queue, QueueItem } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  rules: vi.fn(),
  updateRules: vi.fn(),
  confirmation: vi.fn(),
  pedidos: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  useSession: () => ({ can: () => false }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: { rules: api.rules, updateRules: api.updateRules, confirmation: api.confirmation },
  crecheApi: { pedidos: api.pedidos },
}));

import { RulesSettingsCard } from "@/components/app/RulesSettingsCard";
import { PedidosCreche } from "@/components/creche/Pedidos";

const UNSAVED = {
  daycareSlots: 20,
  boardingSlots: 15,
  vanSeats: 10,
  overbookPercent: 110,
  attendantCanConfirm: null,
  responseHours: null,
  vanWeekdays: null,
  closedWeekdays: [0],
  puppyMaxMonths: 12,
  smallMaxKg: 10,
  mediumMaxKg: 20,
  turmaSlotsFilhotes: null,
  turmaSlotsPequenos: null,
  turmaSlotsMedios: null,
  turmaSlotsGrandes: null,
};

const item = {
  id: "r1",
  petName: "Thor",
  title: "Creche, 28/12",
  breed: "",
  tutorName: "Ana Souza",
  kind: "creche",
  status: "pendente",
  startDay: "2026-12-28",
  endDay: "2026-12-28",
  createdAt: new Date().toISOString(),
  total: 8000,
  lines: [],
  checks: [],
  changed: [],
  fits: true,
  canOverbook: false,
  vanIdaFull: false,
  vanVoltaFull: false,
  overdue: true,
} as unknown as QueueItem;

const queue: Queue = {
  today: "2026-12-24",
  now: new Date().toISOString(),
  pending: [item],
  waitingTutor: [],
  recent: [],
  rules: { daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 },
};

beforeEach(() => {
  api.rules.mockReset().mockResolvedValue(UNSAVED);
  api.updateRules.mockReset().mockResolvedValue(UNSAVED);
  api.pedidos.mockReset().mockResolvedValue(queue);
  api.confirmation.mockReset().mockResolvedValue({ canConfirm: true, approvers: ["Marina"] });
});
afterEach(cleanup);

// O jsdom não tem <dialog> modal.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

describe("PET-76 regras da creche em Configurações", () => {
  it("creche que nunca salvou vê a sugestão preenchida, que só vale ao salvar", async () => {
    render(<RulesSettingsCard canEdit creche />);
    const hours = (await screen.findByLabelText("Prazo em horas")) as HTMLInputElement;
    await waitFor(() => expect(hours.value).toBe("24"));
    expect((screen.getByLabelText("O atendente também confirma") as HTMLInputElement).checked).toBe(true);
    // O último grupo de dias é o da van (o primeiro é o dos dias fechados).
    const vanDays = screen.getAllByRole("button", { name: "Seg" });
    expect(vanDays[vanDays.length - 1]!.getAttribute("aria-pressed")).toBe("true");
    const vanSabs = screen.getAllByRole("button", { name: "Sáb" });
    expect(vanSabs[vanSabs.length - 1]!.getAttribute("aria-pressed")).toBe("false");
    expect(api.updateRules).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    expect(api.updateRules).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e salvar", hidden: true }));
    await waitFor(() =>
      expect(api.updateRules).toHaveBeenCalledWith({
        attendantCanConfirm: true,
        responseHours: 24,
        vanWeekdays: [1, 2, 3, 4, 5],
      }),
    );
  });

  it("loja sem creche não vê as regras de reserva", async () => {
    render(<RulesSettingsCard canEdit />);
    await screen.findByLabelText("Vagas por dia");
    expect(screen.queryByLabelText("Prazo em horas")).toBeNull();
  });
});

describe("PET-76 fila de pedidos", () => {
  it("destaca o pedido fora do prazo", async () => {
    render(<PedidosCreche />);
    expect(await screen.findByText("Fora do prazo de resposta")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Confirmar pedido" })).toBeTruthy();
  });

  it("atendente sem permissão vê quem chamar e não confirma", async () => {
    api.confirmation.mockResolvedValue({ canConfirm: false, approvers: ["Marina", "Paulo"] });
    render(<PedidosCreche />);
    expect((await screen.findAllByText(/chame Marina ou Paulo/)).length).toBeGreaterThan(0);
    await screen.findByText("Fora do prazo de resposta");
    expect(screen.queryByRole("button", { name: "Confirmar pedido" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Recusar" })).toBeNull();
  });
});

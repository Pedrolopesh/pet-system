import type { Queue, QueueItem, RequestView } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  confirmation: vi.fn(),
  pedidos: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  useSession: () => ({ can: () => false }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: { confirmation: api.confirmation },
  crecheApi: { pedidos: api.pedidos },
}));

import { PedidosCreche } from "@/components/creche/Pedidos";

const item = {
  id: "r1",
  petName: "Thor",
  title: "Creche, 05/01 a 06/01",
  breed: "",
  tutorName: "Ana Souza",
  kind: "creche",
  status: "pendente",
  startDay: "2027-01-05",
  endDay: "2027-01-06",
  createdAt: new Date().toISOString(),
  total: 11000,
  lines: [
    { kind: "meia", productId: "p1", label: "Meia Diária de Creche · ter 05/01", day: "2027-01-05", qty: 1, unit: 5500, total: 5500 },
    { kind: "meia", productId: "p1", label: "Meia Diária de Creche · qua 06/01", day: "2027-01-06", qty: 1, unit: 5500, total: 5500 },
  ],
  checks: [],
  changed: [],
  fits: true,
  freeSlots: 20,
  slotLimit: 22,
  canOverbook: false,
  vanIdaFull: false,
  vanVoltaFull: false,
  overdue: false,
} as unknown as QueueItem;

const waiting = {
  id: "r2",
  petName: "Mel",
  title: "Creche, 05/01",
  breed: "",
  tutorName: "Rita Dias",
  kind: "creche",
  status: "aguardando_tutor",
  startDay: "2027-01-05",
  endDay: "2027-01-05",
  createdAt: new Date().toISOString(),
  total: 8000,
  lines: [],
  proposal: { lines: [], total: 8000, startDay: "2027-01-05", endDay: "2027-01-05", message: "", changes: [] },
  refusedBy: null,
  refuseReason: "",
  overCapacity: false,
} as unknown as RequestView;

const queue: Queue = {
  today: "2026-12-31",
  now: new Date().toISOString(),
  pending: [item],
  waitingTutor: [waiting],
  recent: [],
  rules: { daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 },
};

beforeEach(() => {
  api.confirmation.mockReset().mockResolvedValue({ canConfirm: true, approvers: ["Marina"] });
  api.pedidos.mockReset().mockResolvedValue(queue);
});
afterEach(cleanup);

describe("PET-241 fila do computador", () => {
  it("mostra itens, total, vagas livres e a seção Aguardando o tutor", async () => {
    render(<PedidosCreche fila />);
    expect(await screen.findByText("Meia Diária de Creche · ter 05/01")).toBeTruthy();
    expect(screen.getByText("Meia Diária de Creche · qua 06/01")).toBeTruthy();
    expect(screen.getAllByText("R$ 110,00").length).toBeGreaterThan(0);
    expect(screen.getByText(/Vagas livres: 20 de 22/)).toBeTruthy();
    expect(screen.getByText("Aguardando o tutor")).toBeTruthy();
    expect(screen.getByText(/Mel · Creche, 05\/01/)).toBeTruthy();
  });
});

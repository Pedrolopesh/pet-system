import type { Pacotes, Queue } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ pacotes: vi.fn(), sellPackage: vi.fn(), vagasPet: vi.fn(), pedidos: vi.fn(), confirmation: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("@/lib/api", () => ({ crecheApi: api, accountApi: { confirmation: api.confirmation } }));
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => false }) }));
vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

import { PacotesCreche } from "@/components/creche/Pacotes";
import { PedidosCreche } from "@/components/creche/Pedidos";

const pacotes: Pacotes = {
  today: "2026-12-24",
  now: "2026-12-24T12:00:00.000Z",
  activeCount: 3,
  types: [],
  balances: [
    { petId: "p1", petName: "Bento", tutorName: "Mateus Cardoso", packageName: "Pacote de 8 diárias", species: "cao", breed: "SRD", left: 0, total: 8, expiresAt: "2027-01-20", state: "zerado" },
    { petId: "p2", petName: "Maria Antonieta", tutorName: "Ana Beatriz de A. Lima", packageName: "Creche 3 vezes por semana", species: "cao", breed: "Bulldog francês", left: 2, total: 12, expiresAt: "2027-01-10", state: "acabando" },
    { petId: "p3", petName: "Kiko", tutorName: "Renato Alves", packageName: "Pacote de 12 diárias", species: "gato", breed: "SRD", left: 9, total: 12, expiresAt: "2027-01-28", state: "ok" },
  ],
};

const queue: Queue = {
  today: "2026-12-24",
  now: new Date().toISOString(),
  pending: [
    {
      id: "r1", petId: "p1", petName: "Simba", breed: "SRD", species: "cao", tutorName: "Carla Mendes",
      kind: "hotel", status: "pendente", startDay: "2026-12-27", endDay: "2026-12-30",
      title: "Hotel, 27/12 a 30/12", lines: [{ kind: "hotel", productId: "h1", label: "Hotel, 3 noites", day: null, qty: 1, unit: 36000, total: 36000 }],
      total: 42000, createdAt: new Date().toISOString(), answeredAt: null, proposal: null,
      refusedBy: null, refuseReason: "", overCapacity: false,
      checks: [{ text: "Vaga 27–30/12: 3 de 5 livres", tone: "ok" }], changed: [], fits: true,
      canOverbook: false, vanIdaFull: false, vanVoltaFull: false, freeSlots: 5, slotLimit: 22, overdue: false,
    } as Queue["pending"][number],
    {
      id: "r2", petId: "p2", petName: "Maria Antonieta", breed: "Bulldog francês", species: "cao", tutorName: "Ana Beatriz de A. Lima",
      kind: "creche", status: "pendente", startDay: "2026-12-28", endDay: "2026-12-28",
      title: "Creche, 28/12", lines: [{ kind: "creche", productId: "c1", label: "Diária da creche", day: "2026-12-28", qty: 1, unit: 8500, total: 8500 }],
      total: 8500, createdAt: new Date().toISOString(), answeredAt: null, proposal: null,
      refusedBy: null, refuseReason: "", overCapacity: false,
      checks: [{ text: "Vaga 28/12: 0 de 9 livres", tone: "danger" }], changed: [], fits: false,
      canOverbook: true, vanIdaFull: false, vanVoltaFull: false, freeSlots: 0, slotLimit: 22, overdue: false,
    } as Queue["pending"][number],
  ],
  waitingTutor: [],
  recent: [],
  rules: { daycareSlots: 9, boardingSlots: 5, vanSeats: 6, overbookPercent: 110 },
};

beforeEach(() => {
  api.pacotes.mockReset().mockResolvedValue(pacotes);
  api.pedidos.mockReset().mockResolvedValue(queue);
  api.confirmation.mockReset().mockResolvedValue({ canConfirm: true, approvers: ["Marina"] });
  api.vagasPet.mockReset().mockResolvedValue({ petName: "Bento", breed: "SRD", tutorName: "Mateus Cardoso" });
  api.sellPackage.mockReset().mockResolvedValue({ saleId: "s1", petName: "Bento", available: 8 });
});
afterEach(cleanup);

describe("PET-147 saldos e pedidos", () => {
  it("saldos viram cartões em ordem, com barra por diária e Renovar só nos dois primeiros", async () => {
    render(<PacotesCreche />);
    expect(await screen.findByText("0 de 8")).toBeTruthy();
    expect(screen.getByText("2 de 12")).toBeTruthy();
    expect(screen.getByText("9 de 12")).toBeTruthy();
    expect(screen.getByText("Sem saldo")).toBeTruthy();
    expect(screen.getByText("Acabando")).toBeTruthy();
    expect(screen.getByText("Em dia")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Renovar pacote" })).toHaveLength(2);
  });

  it("pedidos: cabe confirma, não cabe propõe outra data, etiquetas antes dos botões", async () => {
    render(<PedidosCreche />);
    expect(await screen.findByRole("button", { name: "Confirmar pedido" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Propor outra data" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Encaixar" })).toBeTruthy();
    expect(screen.getByText("Vaga 27–30/12: 3 de 5 livres")).toBeTruthy();
    expect(screen.getByText("27/12 a 30/12")).toBeTruthy();
  });

  it("filtro Para renovar mostra só os dois primeiros", async () => {
    render(<PacotesCreche />);
    await screen.findByText("0 de 8");
    fireEvent.click(screen.getByRole("button", { name: /Para renovar/ }));
    await waitFor(() => expect(screen.queryByText("9 de 12")).toBeNull());
    expect(screen.getByText("0 de 8")).toBeTruthy();
  });
});

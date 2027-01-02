import type { Queue, QueueItem } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  confirmation: vi.fn(),
  pedidos: vi.fn(),
  recusarPedido: vi.fn(),
  confirmarPedido: vi.fn(),
  payments: vi.fn(),
}));
const sess = vi.hoisted(() => ({ dono: false }));

vi.mock("@/lib/session", () => ({
  useSession: () => ({ can: () => sess.dono }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: { confirmation: api.confirmation },
  crecheApi: { pedidos: api.pedidos, recusarPedido: api.recusarPedido, confirmarPedido: api.confirmarPedido },
}));
vi.mock("@/components/creche/Pagamentos", () => ({ Pagamentos: () => <section data-testid="pagamentos" /> }));

import { PedidosCreche } from "@/components/creche/Pedidos";

const base = {
  petName: "Thor",
  title: "Creche, 05/01",
  breed: "",
  tutorName: "Ana Souza",
  kind: "creche",
  status: "pendente",
  startDay: "2027-01-05",
  endDay: "2027-01-05",
  createdAt: new Date().toISOString(),
  total: 8000,
  lines: [{ kind: "diaria", productId: "p", label: "Creche, diária avulsa", day: null, qty: 1, unit: 8000, total: 8000 }],
  checks: [],
  changed: [],
  fits: true,
  canOverbook: false,
  vanIdaFull: false,
  vanVoltaFull: false,
};
const item = (over: Record<string, unknown>) => ({ ...base, ...over }) as unknown as QueueItem;
const queue = (pending: QueueItem[]): Queue => ({
  today: "2027-01-05",
  now: new Date().toISOString(),
  pending,
  waitingTutor: [],
  recent: [],
  rules: { daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 },
});
const semValores = (q: Queue): Queue => ({
  ...q,
  pending: q.pending.map((p) => {
    const { total: _t, ...r } = p as unknown as Record<string, unknown>;
    return { ...r, lines: p.lines.map((l) => ({ kind: l.kind, productId: l.productId, label: l.label, day: l.day, qty: l.qty })) } as unknown as QueueItem;
  }),
});

beforeEach(() => {
  sess.dono = false;
  api.confirmation.mockReset().mockResolvedValue({ canConfirm: true, approvers: ["Marina"] });
  api.recusarPedido.mockReset().mockResolvedValue({});
  api.confirmarPedido.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe("PET-275 fila de pedidos: atendente (tela 10)", () => {
  it("vê a fila e aceita, mas sem preço, total nem controle de limite", async () => {
    api.pedidos.mockResolvedValue(semValores(queue([item({ id: "a" }), item({ id: "b", petName: "Bob" })])));
    render(<PedidosCreche />);
    expect(await screen.findByText("Bob")).toBeTruthy();
    expect(screen.getAllByText("Creche, diária avulsa").length).toBe(2);
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByText("Total")).toBeNull();
    expect(screen.queryByTestId("pagamentos")).toBeNull();
    expect(screen.queryByRole("link", { name: /Regras da creche/ })).toBeNull();
    expect(screen.getByText("Só o dono e o gerente mudam o limite de encaixes.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Confirmar pedido" }).length).toBe(2);
  });

  it("o dono vê os valores", async () => {
    sess.dono = true;
    api.pedidos.mockResolvedValue(queue([item({ id: "a" })]));
    render(<PedidosCreche />);
    expect(await screen.findByText("Total")).toBeTruthy();
    expect(screen.getAllByText(/R\$\s*80,00/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("pagamentos")).toBeTruthy();
  });

  it("recusa sem motivo não envia; com motivo envia", async () => {
    api.pedidos.mockResolvedValue(queue([item({ id: "a", fits: false, canOverbook: true })]));
    render(<PedidosCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Recusar" }));
    expect(screen.getByText("Recusar o pedido de Thor")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Recusar e avisar" }));
    expect((await screen.findByRole("alert", {})).textContent).toContain("Escreva o motivo da recusa");
    expect(api.recusarPedido).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motivo para o tutor/), { target: { value: "sem vaga" } });
    fireEvent.click(screen.getByRole("button", { name: "Recusar e avisar" }));
    await waitFor(() => expect(api.recusarPedido).toHaveBeenCalledWith("a", "sem vaga"));
  });
});

describe("PET-275 fila de pedidos: vaga que mudou, limite e fila vazia (telas 13, 25 e 14)", () => {
  it("tela 13: avisa que a vaga mudou e lista o que mudou", async () => {
    api.pedidos.mockResolvedValue(
      queue([item({ id: "a", fits: false, canOverbook: true, changed: ["Havia 1 vaga livre em 02/01. Agora não há."] })]),
    );
    render(<PedidosCreche />);
    expect(await screen.findByText("A vaga mudou desde o pedido, revise antes de confirmar")).toBeTruthy();
    expect(screen.getByText("Havia 1 vaga livre em 02/01. Agora não há.")).toBeTruthy();
    expect(screen.getByText(/Vaga revalidada agora, às/)).toBeTruthy();
    expect(screen.queryByText("Limite de encaixes do dia atingido")).toBeNull();
  });

  it("tela 25: limite atingido bloqueia o encaixe e mostra o aviso", async () => {
    sess.dono = true;
    api.pedidos.mockResolvedValue(queue([item({ id: "a", fits: false, canOverbook: false })]));
    render(<PedidosCreche />);
    expect(await screen.findByText("Limite de encaixes do dia atingido")).toBeTruthy();
    const encaixar = screen.getByRole("button", { name: "Encaixar acima do limite" }) as HTMLButtonElement;
    expect(encaixar.disabled).toBe(true);
    fireEvent.click(encaixar);
    expect(api.confirmarPedido).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Recusar" })).toBeTruthy();
  });

  it("atendente não encaixa: o botão fica bloqueado e diz quem pode", async () => {
    api.pedidos.mockResolvedValue(queue([item({ id: "a", fits: false, canOverbook: true })]));
    render(<PedidosCreche />);
    const b = (await screen.findByRole("button", { name: "Encaixar (só dono e gerente)" })) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
  });

  it("tela 14: sem pedidos mostra Fila em dia", async () => {
    api.pedidos.mockResolvedValue(queue([]));
    render(<PedidosCreche />);
    expect(await screen.findByText("Fila em dia")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver reservas confirmadas" })).toBeTruthy();
  });
});

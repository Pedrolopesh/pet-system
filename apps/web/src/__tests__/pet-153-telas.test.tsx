import type { Sale, VagasDayDetail, VagasWeek } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Atendente", role: "atendente" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] } },
    // Atendente sem permissão de gestão.
    can: (p: string) => p !== "manageShop",
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
const week: VagasWeek = {
  from: "2026-12-14",
  today: "2026-12-15",
  limit: 30,
  days: [{ day: "2026-12-15", situation: "aberta", used: 23, limit: 30, waiting: 0, isToday: true, note: "", canOverbook: false }],
};
const detail: VagasDayDetail = { day: "2026-12-15", situation: "aberta", used: 23, limit: 30, total: 0, rows: [], waiting: [] };
vi.mock("@/lib/api", () => ({
  crecheApi: { vagas: vi.fn(async () => week), vagasDay: vi.fn(async () => detail) },
  capacityApi: { setSettings: vi.fn() },
}));

import { SaleReceipt } from "@/components/app/SaleReceipt";
import { VagasCreche } from "@/components/creche/Vagas";

afterEach(cleanup);

const sale = (discount: number): Sale =>
  ({
    id: "s1",
    number: 421,
    at: "2026-12-26T12:00:00Z",
    payment: "pix",
    discount,
    total: 6290,
    client: { id: "c1", name: "Ana" },
    employee: { id: "e1", name: "Caio" },
    pet: null,
    purchases: [],
    finished: [],
    items: [{ productId: "p1", name: "Ração", qty: 1, unitPrice: 6790, packageDays: null }],
  }) as unknown as Sale;

describe("PET-153: recibo e limite", () => {
  it("o recibo com desconto mostra o subtotal e a linha do desconto", () => {
    render(<SaleReceipt sale={sale(500)} />);
    expect(screen.getByText("Subtotal")).toBeTruthy();
    expect(screen.getByText("Desconto")).toBeTruthy();
    expect(screen.getByText(/− R\$\s?5,00/)).toBeTruthy();
  });

  it("o recibo sem desconto não mostra a linha do desconto", () => {
    render(<SaleReceipt sale={sale(0)} />);
    expect(screen.queryByText("Desconto")).toBeNull();
  });

  it("quem não tem permissão de gestão não vê 'Alterar limite'", async () => {
    render(<VagasCreche />);
    await screen.findByText("Limite da creche: 30 pets por dia");
    expect(screen.queryByRole("button", { name: "Alterar limite" })).toBeNull();
  });
});

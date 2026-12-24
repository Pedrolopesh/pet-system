import type { Pacotes, Product, VagasDayDetail, VagasWeek } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  vagas: vi.fn(),
  vagasDay: vi.fn(),
  vagasPet: vi.fn(),
  reserve: vi.fn(),
  promote: vi.fn(),
  petSearch: vi.fn(),
  pacotes: vi.fn(),
}));
const products = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn(), create: vi.fn() }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("pet=p1") }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => true }) }));
vi.mock("@/lib/api", () => ({ crecheApi: api, capacityApi: {}, productsApi: products }));
vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/creche/PetPicker", () => ({
  PetPicker: ({ onPick }: { onPick: (h: { petId: string }) => void }) => (
    <button type="button" onClick={() => onPick({ petId: "p1" })}>
      Escolher Thor
    </button>
  ),
}));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { PacotesCreche } from "@/components/creche/Pacotes";
import { ServicosCreche } from "@/components/creche/Servicos";
import { VagasCreche } from "@/components/creche/Vagas";

const DAY = "2026-12-31";
const week = (canOverbook: boolean): VagasWeek => ({
  from: DAY,
  today: DAY,
  limit: 1,
  days: [{ day: DAY, situation: "lotada", used: 1, limit: 1, waiting: 0, isToday: true, note: "", canOverbook }],
});
const detail: VagasDayDetail = {
  day: DAY,
  situation: "lotada",
  used: 1,
  limit: 1,
  total: 0,
  rows: [],
  waiting: [],
};

async function openReserve(canOverbook: boolean) {
  api.vagas.mockResolvedValue(week(canOverbook));
  render(<VagasCreche />);
  await screen.findByText("Nenhuma reserva neste dia");
  fireEvent.click(screen.getByRole("button", { name: "Reservar vaga" }));
  fireEvent.click(screen.getByRole("button", { name: "Escolher Thor" }));
  await screen.findByRole("button", { name: "Pôr na espera" });
}

const mensal = {
  id: "m1",
  name: "Mensal 3x",
  price: 90000,
  billingType: "mensal",
  serviceLine: "creche",
  packageDays: null,
  validityDays: 30,
  onlineBooking: true,
  occupiesSlot: true,
  active: true,
} as unknown as Product;

beforeEach(() => {
  api.vagasDay.mockReset().mockResolvedValue(detail);
  api.vagasPet.mockReset().mockResolvedValue({
    petId: "p1",
    petName: "Thor",
    breed: "",
    tutorName: "Ana",
    packageLabel: "Mensal",
    plan: null,
  });
  api.reserve.mockReset().mockResolvedValue({ reserved: [DAY], skipped: [], waitlisted: false });
  products.list.mockReset().mockResolvedValue([mensal]);
  products.update.mockReset().mockResolvedValue(mensal);
});
afterEach(cleanup);

describe("PET-116 encaixe na Agenda de vagas", () => {
  it("ligado: confirma o encaixe em dia lotado", async () => {
    await openReserve(true);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar encaixe" }));
    await waitFor(() =>
      expect(api.reserve).toHaveBeenCalledWith(expect.objectContaining({ day: DAY, confirmOverCapacity: true })),
    );
  });

  it("desligado, sem permissão ou no teto: só a lista de espera", async () => {
    await openReserve(false);
    expect(screen.queryByRole("button", { name: "Confirmar encaixe" })).toBeNull();
  });
});

describe("PET-116 validade do mensal", () => {
  it("o serviço mostra a validade e salva o valor novo", async () => {
    render(<ServicosCreche mode="pacotes" />);
    expect(await screen.findByText(/vale 30 dias/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText(/Validade \(dias\)/), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(products.update).toHaveBeenCalledWith("m1", expect.objectContaining({ validityDays: 45 })),
    );
  });

  it("a venda mostra a validade, sem '+ mensal diárias'", async () => {
    const data: Pacotes = {
      today: DAY,
      now: `${DAY}T12:00:00.000Z`,
      activeCount: 0,
      types: [{ productId: "m1", name: "Mensal 3x", price: 90000, days: null, validityDays: 30, kind: "mensal", pets: 0 }],
      balances: [],
    };
    api.pacotes.mockResolvedValue(data);
    render(<PacotesCreche />);
    expect(await screen.findByText("Mensal, vale 30 dias")).toBeTruthy();
    expect(screen.getByText("Mensal · vale 30 dias")).toBeTruthy();
    expect(document.body.textContent).not.toContain("mensal diárias");
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }) }));
const api = vi.hoisted(() => ({ products: vi.fn(), clients: vi.fn(), employees: vi.fn(), agenda: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/api", () => ({
  productsApi: { list: api.products },
  clientsApi: { list: api.clients },
  employeesApi: { list: api.employees },
  agendaApi: { list: api.agenda, get: vi.fn() },
  salesApi: { create: api.create },
}));

import { PosBoard } from "@/components/app/PosBoard";

const servico = (id: string, name: string) => ({ id, name, category: "servico", price: 5000, stock: null, minStock: 0, billingType: null, active: true });
const atendimento = (id: string, pet: string, clientId: string, serviceId: string, name: string) => ({
  id, startsAt: "2026-12-31T12:00:00.000Z", status: "pronto", saleId: null, employee: null,
  pet: { id: `p-${id}`, name: pet }, client: { id: clientId, name: clientId }, service: { id: serviceId, name },
});

beforeEach(() => {
  api.products.mockResolvedValue([servico("s1", "Diária"), servico("s2", "Tosa")]);
  api.clients.mockResolvedValue([{ id: "bruno", name: "Bruno", pets: [] }, { id: "ana", name: "Ana", pets: [] }]);
  api.employees.mockResolvedValue([{ id: "e1", name: "Diego", role: "atendente", active: true }]);
  api.agenda.mockResolvedValue([atendimento("1", "Mel", "bruno", "s1", "Diária"), atendimento("2", "Thor", "ana", "s2", "Tosa")]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const cliente = () => screen.getByRole("combobox", { name: "Cliente" }) as HTMLSelectElement;

describe("Vender: um tutor por venda", () => {
  it("não junta atendimento de outro tutor nem troca o cliente", async () => {
    render(<PosBoard />);
    fireEvent.click(await screen.findByRole("button", { name: /Mel · Diária/ }));
    fireEvent.click(screen.getByRole("button", { name: /Thor · Tosa/ }));
    expect(cliente().value).toBe("bruno");
    expect(cliente().disabled).toBe(true);
    expect(screen.getByText(/Cobrando o atendimento de Mel/)).toBeTruthy();
    expect(toast).toHaveBeenCalledWith("Thor é de outro tutor. Feche esta venda antes de cobrar.", "error");
  });

  it("tirar o serviço do carrinho solta o atendimento", async () => {
    render(<PosBoard />);
    fireEvent.click(await screen.findByRole("button", { name: /Mel · Diária/ }));
    fireEvent.click(screen.getByRole("button", { name: "Tirar um Diária" }));
    expect(screen.queryByText(/Cobrando/)).toBeNull();
    expect(screen.getByRole("button", { name: /Mel · Diária/ })).toBeTruthy();
    expect(cliente().disabled).toBe(false);
  });
});

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: unknown; href: string }) => <a href={href}>{children as never}</a> }));
const api = vi.hoisted(() => ({
  products: vi.fn(), clients: vi.fn(), employees: vi.fn(), agenda: vi.fn(),
  occupancy: vi.fn(), calendar: vi.fn(), closeDay: vi.fn(), requestCode: vi.fn(), login: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  productsApi: { list: api.products },
  clientsApi: { list: api.clients },
  employeesApi: { list: api.employees },
  agendaApi: { list: api.agenda, get: vi.fn() },
  salesApi: { create: vi.fn() },
  capacityApi: { occupancy: api.occupancy },
  calendarApi: { list: api.calendar, create: vi.fn() },
  crecheApi: { closeDay: api.closeDay, reopenDay: vi.fn() },
  authApi: { requestCode: api.requestCode, login: api.login },
}));
vi.mock("@/lib/tutor", () => ({
  publicApi: { requestCode: api.requestCode, verify: vi.fn(), demo: vi.fn() },
  tutorApi: { profile: vi.fn() },
  tutorToken: { set: vi.fn() },
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: null, start: vi.fn(), restore: vi.fn().mockResolvedValue(false), logout: vi.fn(), can: () => true }),
}));
vi.mock("@/lib/loja", () => ({
  useLoja: () => ({ doCaminho: false, prefixo: "", slug: "" }),
  lojaLink: () => "/portal",
}));
vi.mock("@/components/auth/AuthShell", () => ({ useEntrada: () => ({ estado: "nenhuma" }) }));

import { PosBoard } from "@/components/app/PosBoard";
import { LoginForm } from "@/components/auth/LoginForm";
import { VagasDaSemana } from "@/components/creche/ReservasVagas";
import { TutorLogin } from "@/components/portal/TutorLogin";

beforeAll(() => {
  const d = HTMLDialogElement.prototype as unknown as { showModal: () => void; close: () => void };
  d.showModal = function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  d.close = function (this: HTMLDialogElement) { this.removeAttribute("open"); };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-169 · aviso do que falta", () => {
  it("Entrar (equipe): sem e-mail diz 'Informe seu e-mail' junto do campo, ligado ao campo", async () => {
    const { container } = render(<LoginForm />);
    fireEvent.submit(container.querySelector("form")!);
    // PET-203: o mesmo texto aparece no topo e junto ao campo.
    await waitFor(() => expect(screen.getAllByText("Informe seu e-mail")).toHaveLength(2));
    const msg = document.getElementById("login-email-msg")!;
    expect(msg.getAttribute("role")).toBe("alert");
    const campo = screen.getByLabelText(/E-mail/);
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.getAttribute("aria-describedby")).toBe(msg.id);
    expect(msg.querySelector("svg")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(campo));
    expect(api.login).not.toHaveBeenCalled();
  });

  it("Entrar por código: sem e-mail também avisa e não chama a API", async () => {
    const { container } = render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com código por e-mail" }));
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(screen.getAllByText("Informe seu e-mail")).toHaveLength(2));
    const msg = document.getElementById("login-email-msg")!;
    expect(screen.getByLabelText(/E-mail/).getAttribute("aria-describedby")).toBe(msg.id);
    expect(api.requestCode).not.toHaveBeenCalled();
  });

  it("Portal do tutor: sem e-mail diz 'Informe seu e-mail' junto do campo", async () => {
    const { container } = render(<TutorLogin slug="ctd" isDemo={false} onDone={vi.fn()} />);
    fireEvent.submit(container.querySelector("form")!);
    const msg = await screen.findByText("Informe seu e-mail");
    expect(msg.getAttribute("role")).toBe("alert");
    const campo = screen.getByLabelText(/E-mail/);
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.getAttribute("aria-describedby")).toBe(msg.id);
    expect(msg.querySelector("svg")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(campo));
    expect(api.requestCode).not.toHaveBeenCalled();
  });

  it("Vender: carrinho vazio explica ao lado do botão e some quando entra um item", async () => {
    api.products.mockResolvedValue([
      { id: "1", name: "Escova", category: "acessorios", price: 3990, cost: 0, stock: 5, minStock: 0, active: true,
        durationMinutes: null, onlineBooking: false, performerRole: null, billingType: null, serviceLine: null,
        packageDays: null, validityDays: null, daysPerWeek: null, occupiesSlot: false },
    ]);
    api.clients.mockResolvedValue([]);
    api.employees.mockResolvedValue([]);
    api.agenda.mockResolvedValue([]);
    render(<PosBoard />);
    const msg = await screen.findByText("Adicione um item para fechar a venda");
    const botao = screen.getByRole("button", { name: /Fechar venda/ }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(botao.getAttribute("aria-describedby")).toBe(msg.id);
    fireEvent.click(await screen.findByRole("button", { name: "Adicionar Escova" }));
    await waitFor(() => expect(screen.queryByText("Adicione um item para fechar a venda")).toBeNull());
  });

  it("Reservas · Fechar um dia: sem data diz 'Escolha o dia' e some com a data", async () => {
    api.occupancy.mockResolvedValue([]);
    api.calendar.mockResolvedValue([]);
    render(<VagasDaSemana today="2026-12-28" />);
    const criar = api.closeDay;
    fireEvent.click(await screen.findByRole("button", { name: /Fechar um dia/ }));
    const botao = screen.getByRole("button", { name: "Fechar o dia" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(screen.queryByText("Escolha o dia")).toBeNull();
    fireEvent.click(botao);
    const msg = await screen.findByText("Escolha o dia");
    expect(msg.getAttribute("role")).toBe("alert");
    expect(msg.querySelector("svg")).toBeTruthy();
    const campo = screen.getByLabelText(/^Dia/);
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(campo.getAttribute("aria-describedby")).toBe(msg.id);
    expect(document.activeElement).toBe(campo);
    expect(criar).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "2026-12-30" } });
    await waitFor(() => expect(screen.queryByText("Escolha o dia")).toBeNull());
    expect(campo.getAttribute("aria-invalid")).toBeNull();
    criar.mockResolvedValue({ day: "2026-12-30", reservations: 0, action: null, released: 0, emailed: [], whatsapp: [] });
    fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
    await waitFor(() => expect(criar).toHaveBeenCalledTimes(1));
    expect(criar.mock.calls[0]![0]).toMatchObject({ day: "2026-12-30" });
  });
});

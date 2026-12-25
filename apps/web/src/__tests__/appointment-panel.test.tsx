import type { Appointment, AppointmentStatus, ServiceLine, Shop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, plan: "pago", trialEndsAt: null, businessTypes: types, logoUrl: null, coverUrl: null, brandColor: null, brandBarColor: null, brandAccentColor: null },
    },
    ready: true,
    restore: vi.fn(),
    logout: vi.fn(),
    can: () => true,
  }),
}));

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar (mesmo padrão de overlay.test).
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const prep = vi.fn();
const setStatusApi = vi.fn();
const getApi = vi.fn();
const saleApi = vi.fn();
vi.mock("@/lib/api", () => ({
  accountApi: { confirmation: vi.fn() },
  agendaApi: { setStatus: (...a: unknown[]) => setStatusApi(...a), get: (...a: unknown[]) => getApi(...a), update: vi.fn() },
  salesApi: { create: (...a: unknown[]) => saleApi(...a) },
  crecheApi: { entryPrep: (...a: unknown[]) => prep(...a), entry: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

import { AppointmentDetail } from "@/components/app/AppointmentDetail";

const appt: Appointment = {
  id: "a1",
  status: "confirmado" satisfies AppointmentStatus,
  startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
  endsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  price: 12_000,
  notes: "",
  client: { id: "c1", name: "Ana Souza", phone: "" },
  pet: { id: "p1", name: "Thor", species: "cao", breed: "" },
  service: { id: "s1", name: "Diária", serviceLine: "creche" satisfies ServiceLine, occupiesSlot: true },
  employee: null,
  saleId: null,
  source: "balcao",
  withTransport: false,
  transportPrice: null,
  overCapacity: false,
  overCapacityBy: null,
  overCapacityAt: null,
};

afterEach(cleanup);

describe("detalhe do atendimento (PET-56/PET-23)", () => {
  it("creche: abre como painel sobre a tela e fecha por Esc, clique fora e botão", () => {
    const closed = vi.fn();
    render(<AppointmentDetail appointment={appt} employees={[]} onClose={closed} onChanged={vi.fn()} />);
    const painel = screen.getByRole("dialog", { name: "Thor · Diária" });
    expect(painel.classList.contains("overlay")).toBe(true);
    expect(painel.hasAttribute("open")).toBe(true);
    // Esc fecha
    fireEvent(painel, new Event("cancel", { bubbles: true, cancelable: true }));
    expect(closed).toHaveBeenCalledTimes(1);
    // clique na película (cai no próprio dialog) fecha
    fireEvent.click(painel);
    expect(closed).toHaveBeenCalledTimes(2);
    // o botão Fechar fecha
    fireEvent.click(within(painel).getByRole("button", { name: "Fechar" }));
    expect(closed).toHaveBeenCalledTimes(3);
    // o conteúdo do detalhe está dentro do painel
    expect(within(painel).getByText("Quando")).toBeTruthy();
  });

  it("loja sem creche: continua com o modal de sempre, igual ao de hoje", () => {
    types = ["petshop"];
    const closed = vi.fn();
    const { container } = render(<AppointmentDetail appointment={appt} employees={[]} onClose={closed} onChanged={vi.fn()} />);
    const modal = screen.getByRole("dialog", { name: "Thor · Diária" });
    expect(modal.classList.contains("modal")).toBe(true);
    expect(modal.classList.contains("overlay")).toBe(false);
    expect(container.querySelector("dialog.overlay")).toBeNull();
    // Esc e clique fora seguem fechando, como no modal antigo
    fireEvent(modal, new Event("cancel", { bubbles: true, cancelable: true }));
    fireEvent.click(modal);
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it("PET-129: começar a diária sem entrada abre a gaveta de entrada, sem chamar a API de status", () => {
    types = ["creche"];
    prep.mockReturnValue(new Promise(() => {}));
    const a: Appointment = { ...appt, startsAt: new Date().toISOString(), status: "confirmado", arrivedAt: null };
    render(<AppointmentDetail appointment={a} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Em atendimento/ }));
    expect(prep).toHaveBeenCalledWith("p1", "a1");
    expect(setStatusApi).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Registrar entrada" })).toBeTruthy();
  });

  it.each([-1, 1])("PET-129: reserva de %i dia(s) não abre a gaveta e segue pelo status", (delta) => {
    types = ["creche"];
    prep.mockClear();
    setStatusApi.mockReturnValue(new Promise(() => {}));
    const starts = new Date(Date.now() + delta * 86_400_000).toISOString();
    const a: Appointment = { ...appt, startsAt: starts, status: "confirmado", arrivedAt: null };
    render(<AppointmentDetail appointment={a} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Em atendimento/ }));
    expect(prep).not.toHaveBeenCalled();
    expect(setStatusApi).toHaveBeenCalledWith("a1", "em_atendimento");
  });

  it("PET-129: em atendimento sem entrada gravada avança para pronto pelo status", () => {
    types = ["creche"];
    prep.mockClear();
    setStatusApi.mockReturnValue(new Promise(() => {}));
    const a: Appointment = { ...appt, startsAt: new Date().toISOString(), status: "em_atendimento", arrivedAt: null };
    render(<AppointmentDetail appointment={a} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Pronto/ }));
    expect(prep).not.toHaveBeenCalled();
    expect(setStatusApi).toHaveBeenCalledWith("a1", "pronto");
  });

  it("PET-129: erro ao carregar a entrada aparece dentro da gaveta, com tentar de novo", async () => {
    types = ["creche"];
    prep.mockRejectedValue(new Error("falhou"));
    const a: Appointment = { ...appt, startsAt: new Date().toISOString(), status: "confirmado", arrivedAt: null };
    render(<AppointmentDetail appointment={a} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Em atendimento/ }));
    const gaveta = screen.getByRole("dialog", { name: "Registrar entrada" });
    const alerta = await within(gaveta).findByRole("alert");
    expect(alerta.textContent).toContain("Algo deu errado");
    expect(within(gaveta).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("PET-129: cobrar termina no painel, com valor e forma de pagamento", async () => {
    types = ["creche"];
    saleApi.mockResolvedValue({});
    getApi.mockResolvedValue({ ...appt, saleId: "v1" });
    const changed = vi.fn();
    const a: Appointment = { ...appt, status: "pronto", arrivedAt: new Date().toISOString() };
    const emp = [{ id: "e1", name: "Bia", role: "atendente", active: true, salesThisMonth: 0, revenueThisMonth: 0 }] as never;
    render(<AppointmentDetail appointment={a} employees={emp} onClose={vi.fn()} onChanged={changed} />);
    fireEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    expect(screen.queryByRole("link", { name: /Cobrar/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Forma de pagamento"), { target: { value: "dinheiro" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cobrança" }));
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    expect(saleApi).toHaveBeenCalledWith({
      items: [{ productId: "s1", qty: 1 }],
      clientId: "c1",
      petId: "p1",
      employeeId: "e1",
      payment: "dinheiro",
      appointmentIds: ["a1"],
    });
  });

  it("PET-129: diária que já tem entrada avança o status direto", () => {
    types = ["creche"];
    setStatusApi.mockReturnValue(new Promise(() => {}));
    const a: Appointment = { ...appt, status: "em_atendimento", arrivedAt: new Date().toISOString() };
    render(<AppointmentDetail appointment={a} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Pronto/ }));
    expect(setStatusApi).toHaveBeenCalledWith("a1", "pronto");
  });
});
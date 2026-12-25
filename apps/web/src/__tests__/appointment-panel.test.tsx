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
vi.mock("@/lib/api", () => ({
  accountApi: { confirmation: vi.fn() },
  agendaApi: { setStatus: (...a: unknown[]) => setStatusApi(...a), get: vi.fn(), update: vi.fn() },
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
    const a: Appointment = { ...appt, status: "confirmado", arrivedAt: null };
    render(<AppointmentDetail appointment={a} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Em atendimento/ }));
    expect(prep).toHaveBeenCalledWith("p1", "a1");
    expect(setStatusApi).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Registrar entrada" })).toBeTruthy();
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
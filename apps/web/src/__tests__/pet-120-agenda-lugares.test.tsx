import type { Appointment } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"], opensAt: "08:00", closesAt: "19:00" } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const TODAY = new Date();
const at = (h: number) => new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate(), h, 0).toISOString();
const make = (id: string, pet: string, occupiesSlot: boolean, h: number): Appointment => ({
  id,
  status: "confirmado",
  startsAt: at(h),
  endsAt: at(h + 1),
  price: 0,
  notes: "",
  client: { id: "c1", name: "Ana Souza", phone: "" },
  pet: { id: `p-${id}`, name: pet, species: "cao", breed: "" },
  service: { id: `s-${id}`, name: occupiesSlot ? "Diária de creche" : "Banho e tosa", serviceLine: "creche", occupiesSlot, serviceKind: occupiesSlot ? "creche" : "banho" },
  employee: null,
  saleId: null,
  source: "balcao",
  withTransport: false,
  transportPrice: null,
  overCapacity: false,
  overCapacityBy: null,
  overCapacityAt: null,
});
const creche = make("c1", "Bento", true, 9);
const banho = make("b1", "Thor", false, 10);

const api = vi.hoisted(() => ({
  agendaApi: { list: vi.fn(), setStatus: vi.fn() },
  employeesApi: { list: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: {
    turmas: vi.fn(async () => ({
      day: "",
      daycare: { used: 1, limit: 25 },
      turmas: [],
      semTurma: [],
      hotel: { used: 0, limit: 6, pets: [] },
    })),
  },
}));
vi.mock("@/lib/api", () => api);

import { AgendaBoard } from "@/components/app/AgendaBoard";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

afterEach(cleanup);

describe("PET-120 · Agenda da creche: grade e lugares", () => {
  it("atendimento de creche fica fora da grade de horas e aparece na lista do dia", async () => {
    api.agendaApi.list.mockResolvedValue([creche, banho]);
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".day-list .list-appt").length).toBe(2));
    const grade = Array.from(container.querySelectorAll(".col .appt")).map((el) => el.textContent ?? "");
    expect(grade).toHaveLength(1);
    expect(grade[0]).toContain("Thor");
    expect(grade.join(" ")).not.toContain("Bento");
  });

  it("PET-134: lista e grade mostram o card do serviço, também com API que ainda não manda o serviço", async () => {
    const semCampo = (a: Appointment): Appointment => {
      const { serviceKind: _ignora, ...service } = a.service;
      void _ignora;
      return { ...a, service };
    };
    api.agendaApi.list.mockResolvedValue([semCampo(creche), semCampo(banho)]);
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".day-list .list-appt").length).toBe(2));
    const lista = [...container.querySelectorAll(".day-list .list-appt.cs")].map((el) => el.getAttribute("data-servico"));
    expect(lista).toEqual(["creche", "banho"]);
    expect(container.querySelector(".col .appt.cs[data-servico='banho']")).toBeTruthy();
    expect(container.querySelector(".day-list .list-appt.cs .cs-servico")?.textContent).toBe("Creche");
  });

  it("na lista do dia o profissional fica em linha própria, sem partir o nome", async () => {
    api.agendaApi.list.mockResolvedValue([
      { ...banho, service: { ...banho.service, name: "Banho Porte Pequeno" }, employee: { id: "e1", name: "Caio Martins" } },
    ]);
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".day-list .list-appt").length).toBe(1));
    const pro = container.querySelector(".day-list .list-appt-pro")!;
    expect(pro.textContent).toBe("Caio Martins");
    const servico = [...container.querySelectorAll(".day-list .list-appt small")].find((s) => s.textContent === "Banho Porte Pequeno");
    expect(servico).toBeTruthy();
  });

  it("a confirmação de cancelar não passa para outro atendimento (PET-139)", async () => {
    api.agendaApi.list.mockResolvedValue([creche, make("c2", "Luna", true, 11)]);
    api.agendaApi.setStatus.mockClear();
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".day-list .list-appt").length).toBe(2));
    const itens = () => container.querySelectorAll<HTMLElement>(".day-list .list-appt");
    fireEvent.click(itens()[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    await screen.findByRole("button", { name: "Sim, cancelar" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(itens()[1]!);
    await screen.findAllByText(/Luna/);
    expect(screen.queryByRole("button", { name: "Sim, cancelar" })).toBeNull();
    expect(api.agendaApi.setStatus).not.toHaveBeenCalled();
  });

  it("cancelar pela lista do dia recarrega os lugares do topo", async () => {
    api.agendaApi.list.mockResolvedValue([creche]);
    api.agendaApi.setStatus.mockResolvedValue({ ...creche, status: "cancelado" });
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".day-list .list-appt").length).toBe(1));
    await waitFor(() => expect(api.crecheApi.turmas).toHaveBeenCalled());
    const antes = api.crecheApi.turmas.mock.calls.length;
    fireEvent.click(container.querySelector(".day-list .list-appt")!);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(api.agendaApi.setStatus).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Sim, cancelar" }));
    await waitFor(() => expect(api.agendaApi.setStatus).toHaveBeenCalledWith("c1", "cancelado"));
    await waitFor(() => expect(api.crecheApi.turmas.mock.calls.length).toBeGreaterThan(antes));
  });
});

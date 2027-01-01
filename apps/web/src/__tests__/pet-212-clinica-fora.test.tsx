import type { Account } from "@petsystem/contracts";
import { roleInBusinessTypes } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sessao = vi.hoisted(() => ({ tipos: ["petshop", "banho", "creche"] as string[] }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { id: "u1", name: "Marina", role: "dono" },
      shop: { id: "s1", name: "Patas", isDemo: false, businessTypes: sessao.tipos, opensAt: "08:00", closesAt: "19:00" },
    },
    can: () => true,
    reload: vi.fn(async () => undefined),
  }),
}));
const emp = (id: string, name: string, role: string) => ({ id, name, role, active: true, salesThisMonth: 2, revenueThisMonth: 100 });
const EQUIPE = [emp("1", "Marina Costa", "gerente"), emp("2", "Caio Martins", "banho"), emp("3", "Dra. Helena Prado", "veterinario")];
const api = vi.hoisted(() => ({
  employees: { list: vi.fn(), create: vi.fn(), update: vi.fn() },
  account: vi.fn(),
  agenda: vi.fn<() => Promise<unknown[]>>(async () => []),
}));
vi.mock("@/lib/api", () => ({
  employeesApi: api.employees,
  driversApi: { list: vi.fn(async () => []) },
  agendaApi: { list: () => api.agenda() },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: {
    turmas: vi.fn(async () => ({
      day: "",
      daycare: { used: 0, limit: 25 },
      turmas: [],
      semTurma: [],
      hotel: { used: 0, limit: 6, pets: [] },
    })),
  },
  accountApi: {
    get: () => api.account(),
    updateShop: vi.fn(),
    rules: vi.fn(async () => ({ daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 })),
  },
  instagramApi: { settings: vi.fn(async () => null) },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";
import TeamPage from "@/app/app/equipe/page";
import SettingsPage from "@/app/app/configuracoes/page";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => {
  sessao.tipos = ["petshop", "banho", "creche"];
  api.employees.list.mockResolvedValue(EQUIPE);
  api.agenda.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-212 · mapa função → tipo de negócio", () => {
  it("veterinário é da clínica, banho do banho e tosa, cuidador da creche; gerente e atendente valem para todos", () => {
    expect(roleInBusinessTypes("veterinario", ["clinica"])).toBe(true);
    expect(roleInBusinessTypes("veterinario", ["petshop", "creche"])).toBe(false);
    expect(roleInBusinessTypes("banho", ["banho"])).toBe(true);
    expect(roleInBusinessTypes("banho", ["petshop"])).toBe(false);
    expect(roleInBusinessTypes("banho", ["creche"])).toBe(false);
    expect(roleInBusinessTypes("cuidador", ["creche"])).toBe(true);
    expect(roleInBusinessTypes("cuidador", ["clinica"])).toBe(false);
    for (const r of ["gerente", "atendente"] as const) expect(roleInBusinessTypes(r, ["clinica"])).toBe(true);
  });
});

describe("PET-212 · Equipe", () => {
  it("clínica desligada: 0 veterinários no ranking e 1 na seção à parte, editável, sem troféu", async () => {
    const { container } = render(<TeamPage />);
    await screen.findByText("Fora do ranking");
    expect(container.querySelectorAll(".member")).toHaveLength(2);
    expect(container.querySelector(".team-grid")?.textContent).not.toContain("Helena");
    const fora = container.querySelector(".equipe-fora") as HTMLElement;
    expect(within(fora).getAllByText("Dra. Helena Prado")).toHaveLength(1);
    expect(fora.querySelector(".crown")).toBeNull();
    fireEvent.click(within(fora).getByLabelText("Editar Dra. Helena Prado"));
    await screen.findByText("Editar profissional");
  });

  it("inativo vai para 'Fora do ranking' com a etiqueta Inativo, não vira cartão do ranking", async () => {
    api.employees.list.mockResolvedValue([...EQUIPE, { ...emp("4", "Teste QA Profissional Com Nome Bem Comprido", "atendente"), active: false }]);
    const { container } = render(<TeamPage />);
    await screen.findByText("Fora do ranking");
    expect(container.querySelector(".team-grid")?.textContent).not.toContain("Teste QA");
    const fora = container.querySelector(".equipe-fora") as HTMLElement;
    expect(within(fora).getByText("Inativo")).toBeTruthy();
    expect(within(fora).getByText("Teste QA Profissional Com Nome Bem Comprido")).toBeTruthy();
  });

  it("clínica ligada: veterinário volta ao ranking e a seção à parte some", async () => {
    sessao.tipos = ["petshop", "banho", "creche", "clinica"];
    const { container } = render(<TeamPage />);
    await waitFor(() => expect(container.querySelectorAll(".member")).toHaveLength(3));
    expect(container.querySelector(".equipe-fora")).toBeNull();
  });
});

describe("PET-212 · Agenda", () => {
  it("clínica desligada: 0 colunas de veterinário, na visão de dia e na de semana", async () => {
    const { container } = render(<AgendaBoard />);
    await screen.findByText("Caio Martins");
    expect(container.textContent).not.toContain("Helena");
    fireEvent.click(screen.getByRole("button", { name: /semana/i }));
    await screen.findByText("Caio Martins");
    expect(container.textContent).not.toContain("Helena");
  });

  it("atendimento de quem não tem coluna cai em 'Sem profissional' e continua visível", async () => {
    const hoje = new Date();
    const ini = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 9, 15).toISOString();
    const fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 10, 15).toISOString();
    api.agenda.mockResolvedValue([
      {
        id: "a1", status: "confirmado", startsAt: ini, endsAt: fim, price: 0, notes: "",
        client: { id: "c1", name: "Ana Souza", phone: "" },
        pet: { id: "p1", name: "Zeca", species: "cao", breed: "" },
        service: { id: "s1", name: "Consulta", serviceLine: "creche", occupiesSlot: false },
        employee: { id: "3", name: "Dra. Helena Prado" },
        saleId: null, source: "balcao", withTransport: false, transportPrice: null,
        overCapacity: false, overCapacityBy: null, overCapacityAt: null,
      },
    ]);
    const { container } = render(<AgendaBoard />);
    await screen.findByText("Sem profissional");
    await waitFor(() => expect(container.textContent).toContain("Zeca"));
    expect(container.querySelector(".grid-head")?.textContent).not.toContain("Helena");
  });

  it("clínica ligada: a coluna do veterinário volta", async () => {
    sessao.tipos = ["petshop", "banho", "creche", "clinica"];
    render(<AgendaBoard />);
    await screen.findByText("Dra. Helena Prado");
  });
});

describe("PET-212 · Configurações", () => {
  const conta = (tipos: string[]) =>
    ({
      shop: {
        id: "s1", name: "Patas", opensAt: "08:00", closesAt: "19:00", businessTypes: tipos, plan: "teste",
        trialEndsAt: null, isDemo: false, bookingEnabled: true, slug: "patas", bookingNoticeHours: 2,
        cancelNoticeHours: 2, bookingWindowDays: 7,
      },
      members: [], invites: [], usage: { users: 1, professionals: 0 },
    }) as unknown as Account;

  it("chip selecionado tem o check à esquerda do texto, em todos os tipos ligados", async () => {
    api.account.mockResolvedValue(conta(["petshop", "creche", "clinica"]));
    const { container } = render(<SettingsPage />);
    await screen.findByText("Tipos de negócio");
    const chips = Array.from(container.querySelectorAll<HTMLElement>(".tipo-chip"));
    expect(chips).toHaveLength(5);
    for (const c of chips.filter((x) => x.getAttribute("aria-pressed") === "true")) {
      expect(c.getAttribute("aria-pressed")).toBe("true");
      expect(c.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      expect(c.lastChild?.nodeType).toBe(Node.TEXT_NODE);
    }
  });

  it("tipo desligado fica abaixo dos ligados e liga com 1 clique", async () => {
    api.account.mockResolvedValue(conta(["petshop", "creche"]));
    const { container } = render(<SettingsPage />);
    await screen.findByText("Tipos de negócio");
    // Uma linha só de chips, sem subtítulo de "Desligados"; ligados primeiro.
    expect(container.querySelectorAll('[aria-label="Tipos de negócio"]')).toHaveLength(1);
    expect(container.textContent).not.toContain("Desligados");
    const chips = () => Array.from(container.querySelectorAll<HTMLElement>(".tipo-chip"));
    expect(chips().map((c) => c.getAttribute("aria-pressed"))).toEqual(["true", "true", "false", "false", "false"]);
    expect(chips().map((c) => c.textContent).join(" ")).toMatch(/Hotel.*Banho e tosa.*Clínica/);
    expect(chips()[2]!.querySelector("svg")).toBeNull();
    fireEvent.click(chips()[2]!);
    // O clicado passa para junto dos ligados.
    const ligados = chips().filter((c) => c.getAttribute("aria-pressed") === "true");
    expect(ligados).toHaveLength(3);
    for (const c of ligados) expect(c.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(screen.getByText("Cada tipo liga as áreas dele no menu.")).toBeTruthy();
  });
});

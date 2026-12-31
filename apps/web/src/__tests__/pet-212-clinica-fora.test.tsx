import type { Account } from "@petsystem/contracts";
import { roleInBusinessTypes } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sessao = vi.hoisted(() => ({ tipos: ["petshop", "creche"] as string[] }));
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
}));
vi.mock("@/lib/api", () => ({
  employeesApi: api.employees,
  agendaApi: { list: vi.fn(async () => []) },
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
  sessao.tipos = ["petshop", "creche"];
  api.employees.list.mockResolvedValue(EQUIPE);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-212 · mapa função → tipo de negócio", () => {
  it("veterinário é da clínica, banho do pet shop, cuidador da creche; gerente e atendente valem para todos", () => {
    expect(roleInBusinessTypes("veterinario", ["clinica"])).toBe(true);
    expect(roleInBusinessTypes("veterinario", ["petshop", "creche"])).toBe(false);
    expect(roleInBusinessTypes("banho", ["petshop"])).toBe(true);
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

  it("clínica ligada: veterinário volta ao ranking e a seção à parte some", async () => {
    sessao.tipos = ["petshop", "creche", "clinica"];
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

  it("clínica ligada: a coluna do veterinário volta", async () => {
    sessao.tipos = ["petshop", "creche", "clinica"];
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

  it("chip selecionado tem o check à esquerda do texto, nos 3 tipos", async () => {
    api.account.mockResolvedValue(conta(["petshop", "creche", "clinica"]));
    const { container } = render(<SettingsPage />);
    await screen.findByText("Tipos de negócio");
    const chips = Array.from(container.querySelectorAll<HTMLElement>(".tipo-chip"));
    expect(chips).toHaveLength(3);
    for (const c of chips) {
      expect(c.getAttribute("aria-pressed")).toBe("true");
      expect(c.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      expect(c.lastChild?.nodeType).toBe(Node.TEXT_NODE);
    }
  });

  it("tipo desligado fica abaixo dos ligados e liga com 1 clique", async () => {
    api.account.mockResolvedValue(conta(["petshop", "creche"]));
    const { container } = render(<SettingsPage />);
    await screen.findByText("Tipos de negócio");
    const ligados = container.querySelector('[aria-label="Tipos ligados"]') as HTMLElement;
    const desligados = container.querySelector('[aria-label="Tipos desligados"]') as HTMLElement;
    expect(ligados.querySelectorAll(".tipo-chip")).toHaveLength(2);
    expect(desligados.querySelectorAll(".tipo-chip")).toHaveLength(1);
    expect(ligados.compareDocumentPosition(desligados) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(desligados).getByRole("button", { name: /Clínica/ }));
    const agora = container.querySelector('[aria-label="Tipos ligados"]') as HTMLElement;
    expect(within(agora).getByRole("button", { name: /Clínica/ }).getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector('[aria-label="Tipos desligados"]')).toBeNull();
  });
});

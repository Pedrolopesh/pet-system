import type { Account } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ACCOUNT = {
  shop: {
    id: "s1", name: "CTD", opensAt: "08:00", closesAt: "19:00", businessTypes: ["creche", "hotel"], plan: "teste",
    trialEndsAt: null, isDemo: false, bookingEnabled: true, slug: "ctd", bookingNoticeHours: 2,
    cancelNoticeHours: 2, bookingWindowDays: 7,
  },
  members: [],
  invites: [],
  usage: { users: 1, professionals: 0 },
} as unknown as Account;

const role = vi.hoisted(() => ({ value: "dono", demo: false }));
const api = vi.hoisted(() => ({
  rules: vi.fn(),
  updateRules: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { id: "u1", name: "Marina", role: role.value }, shop: { id: "s1", name: "CTD", isDemo: role.demo, businessTypes: ["creche", "hotel"] } },
    can: (a: string) => (a === "manageShop" ? role.value !== "atendente" : true),
    reload: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: {
    get: vi.fn(async () => ACCOUNT),
    updateShop: vi.fn(), changePlan: vi.fn(), invite: vi.fn(), changeRole: vi.fn(), removeMember: vi.fn(), revokeInvite: vi.fn(), updateBooking: vi.fn(),
    rules: api.rules,
    updateRules: api.updateRules,
  },
  instagramApi: { settings: vi.fn(async () => null) },
}));

import SettingsPage from "@/app/app/configuracoes/page";

beforeEach(() => {
  role.value = "dono";
  role.demo = false;
  api.rules.mockReset().mockResolvedValue({
    daycareSlots: 25, boardingSlots: 15, vanSeats: 10, overbookPercent: 110,
    attendantCanConfirm: true, responseHours: 24, vanWeekdays: [1, 2, 3, 4, 5], closedWeekdays: [0], puppyMaxMonths: 12, smallMaxKg: 10, mediumMaxKg: 20, turmaSlotsFilhotes: null, turmaSlotsPequenos: null, turmaSlotsMedios: null, turmaSlotsGrandes: null,
  });
  api.updateRules.mockReset();
});
afterEach(cleanup);

async function openBlock() {
  render(<SettingsPage />);
  fireEvent.click(await screen.findByRole("button", { name: /Regras da creche/ }));
  return screen.findByLabelText("Vagas por dia");
}

// O jsdom não tem <dialog> modal.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

describe("PET-76 link para as regras", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("chegando por #regras o cartão já vem aberto, mesmo se o endereço mudar depois do primeiro desenho", async () => {
    render(<SettingsPage />);
    window.history.replaceState(null, "", "/app/configuracoes/#regras");
    expect(await screen.findByLabelText("Vagas por dia")).toBeTruthy();
  });
});

describe("PET-41 bloco Configuração de regras", () => {
  it("mostra as quatro perguntas com o valor atual e o resumo com o teto", async () => {
    const creche = (await openBlock()) as HTMLInputElement;
    expect(creche.value).toBe("25");
    expect((screen.getByLabelText("Vagas por noite") as HTMLInputElement).value).toBe("15");
    expect((screen.getByLabelText("Lugares por dia") as HTMLInputElement).value).toBe("10");
    expect((screen.getByLabelText("Encaixe até (%)") as HTMLInputElement).value).toBe("110");
    for (const q of [
      "Quantos pets cabem na creche por dia?",
      "Quantos pets cabem no hotel por noite?",
      "Quantos pets cabem na van por dia?",
      "Até quantos % acima do limite pode encaixar?",
    ])
      expect(screen.getByText(q)).toBeTruthy();
    expect(screen.getAllByText("Padrão da plataforma").length).toBe(4);
    expect(screen.getByText("Resumo antes de salvar")).toBeTruthy();
    expect(screen.getByText("Creche 25 vagas, encaixe até 28")).toBeTruthy();
    expect(screen.getByText("Hotel 15 vagas, encaixe até 17")).toBeTruthy();
  });

  it("o resumo acompanha o que a dona digita e só envia o que mudou", async () => {
    api.updateRules.mockResolvedValue({ daycareSlots: 25, boardingSlots: 15, vanSeats: 10, overbookPercent: 120 });
    await openBlock();
    fireEvent.change(screen.getByLabelText("Encaixe até (%)"), { target: { value: "120" } });
    expect(screen.getByText("Creche 25 vagas, encaixe até 30")).toBeTruthy();
    expect(screen.getByText("Alterado · era 110")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    // PET-198: sem confirmar o resumo, nada é salvo.
    expect(api.updateRules).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e salvar", hidden: true }));
    await waitFor(() => expect(api.updateRules).toHaveBeenCalledWith({ overbookPercent: 120 }));
  });

  it("valida as faixas antes de enviar", async () => {
    await openBlock();
    const save = screen.getByRole("button", { name: "Salvar regras" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Vagas por dia"), { target: { value: "0" } });
    expect(screen.getByText("Use um número inteiro de 1 a 500.")).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Vagas por dia"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Encaixe até (%)"), { target: { value: "99" } });
    expect(screen.getByText("Use um número inteiro de 100 a 200.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Encaixe até (%)"), { target: { value: "201" } });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Lugares por dia"), { target: { value: "12.5" } });
    expect(save.disabled).toBe(true);
    fireEvent.submit(save.closest("form") as HTMLFormElement);
    expect(api.updateRules).not.toHaveBeenCalled();
  });

  it("aceita os limites das faixas (hotel 0, van 0, percentual 100)", async () => {
    await openBlock();
    fireEvent.change(screen.getByLabelText("Vagas por noite"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Lugares por dia"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Encaixe até (%)"), { target: { value: "100" } });
    expect((screen.getByRole("button", { name: "Salvar regras" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("o gerente também vê o bloco", async () => {
    role.value = "gerente";
    expect(((await openBlock()) as HTMLInputElement).value).toBe("25");
  });

  it("o atendente não vê o bloco nem chama a rota", async () => {
    role.value = "atendente";
    render(<SettingsPage />);
    await screen.findByRole("button", { name: /Sua loja/ });
    expect(screen.queryByText("Configuração de regras")).toBeNull();
    expect(api.rules).not.toHaveBeenCalled();
  });

  it("na demonstração só lê: campos travados e sem botão de salvar", async () => {
    role.demo = true;
    const field = (await openBlock()) as HTMLInputElement;
    expect(field.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Salvar regras" })).toBeNull();
    expect(screen.getByText("Na demonstração as regras só podem ser lidas.")).toBeTruthy();
  });
});

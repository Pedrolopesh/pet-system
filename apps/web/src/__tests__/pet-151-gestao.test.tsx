import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const RULES = {
  daycareSlots: 25, boardingSlots: 6, vanSeats: 8, overbookPercent: 110, overbookOnVagas: true, blockExpiredVaccine: false,
  attendantCanConfirm: false, responseHours: 24, vanWeekdays: [1, 2], closedWeekdays: [0], puppyMaxMonths: 12, smallMaxKg: 10, mediumMaxKg: 20,
  turmaSlotsFilhotes: null, turmaSlotsPequenos: null, turmaSlotsMedios: null, turmaSlotsGrandes: null,
};
const hoje = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const amanha = new Date(hoje.getTime() + 2 * 86_400_000);

vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) => (
    <header>
      <h2>{title}</h2>
      <p>{subtitle}</p>
      {children}
    </header>
  ),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: {
    rules: vi.fn(async () => RULES),
    updateRules: vi.fn(),
    get: vi.fn(async () => ({
      members: [
        { id: "1", name: "Diego Ramos", email: "d@x.com", role: "dono", lastLoginAt: null },
        { id: "2", name: "Rafa Nunes", email: "r@x.com", role: "gerente", lastLoginAt: null },
        { id: "3", name: "Bia Rocha", email: "b@x.com", role: "atendente", lastLoginAt: null },
      ],
    })),
  },
  calendarApi: {
    list: vi.fn(async () => [
      { id: "c1", kind: "sem_creche", startDay: iso(amanha), endDay: null, title: "Natal", description: "Natal" },
      { id: "c2", kind: "evento", startDay: iso(amanha), endDay: null, title: "Festa", description: null },
    ]),
  },
  noticesApi: {
    list: vi.fn(async () => [{ id: "n1", text: "Natal: creche fechada", sentAt: new Date().toISOString(), author: "Diego", day: null }]),
    send: vi.fn(),
  },
}));

import { AvisosCreche } from "@/components/creche/Avisos";
import { RulesSettingsCard } from "@/components/app/RulesSettingsCard";

afterEach(cleanup);

describe("PET-151 · Regras da creche (ESTILO-A2 · 08)", () => {
  it("tem os títulos, campos, listas e botões do desenho", async () => {
    render(<RulesSettingsCard tela creche canEdit />);
    expect(await screen.findByRole("heading", { name: "Regras da creche" })).toBeTruthy();
    expect(screen.getByText("Vagas, encaixe, quem confirma pedidos e prazo para responder.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Limites de todo o dia/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Prazo para responder/ })).toBeTruthy();
    for (const l of ["Vagas de creche", "Vagas de hotel", "Lugares na van", "Prazo de resposta (horas)"]) expect(screen.getByLabelText(l)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Encaixe acima do limite" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Quem confirma pedidos" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dias fechados" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Fechar um dia/ })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Salvar regras/ }).length).toBe(2);
    // dono e gerente confirmam; o atendente só entra na lista quando a regra permite
    expect(await screen.findByText("Diego Ramos")).toBeTruthy();
    expect(screen.getByText("Rafa Nunes")).toBeTruthy();
    expect(screen.queryByText("Bia Rocha")).toBeNull();
    // só dias sem creche aparecem em "Dias fechados"
    expect(await screen.findByText("Natal")).toBeTruthy();
    expect(screen.queryByText("Festa")).toBeNull();
  });
});

describe("PET-151 · Mensagens (ESTILO-A2 · 09)", () => {
  it("tem Avisos enviados com a etiqueta Enviado e o cartão Novo aviso", async () => {
    render(<AvisosCreche />);
    expect(await screen.findByRole("heading", { name: "Mensagens" })).toBeTruthy();
    expect(screen.getByText("Avisos aos tutores.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Avisos enviados/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Novo aviso" })).toBeTruthy();
    expect(await screen.findByText("Natal: creche fechada")).toBeTruthy();
    expect(screen.getByText("Enviado")).toBeTruthy();
    expect(screen.getByDisplayValue("Todos os tutores")).toBeTruthy();
    expect(screen.getByLabelText("Mensagem")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar aviso" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Novo aviso/ })).toBeTruthy();
  });
});

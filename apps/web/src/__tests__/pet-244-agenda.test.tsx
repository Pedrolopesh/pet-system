import type { Appointment } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

const state = vi.hoisted(() => ({ list: [] as unknown[], create: vi.fn() }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => state.list), create: (...a: unknown[]) => state.create(...a) },
  employeesApi: { list: vi.fn(async () => []) },
  diaryApi: { settings: vi.fn(async () => ({ config: { momentBanho: true } })) },
  productsApi: {
    list: vi.fn(async () => [{ id: "sv", name: "Banho", price: 50, durationMinutes: 60, occupiesSlot: false, serviceLine: "banho" }]),
  },
  clientsApi: { list: vi.fn(async () => [{ id: "c1", name: "Ana", phone: "", pets: [{ id: "p0", name: "Rex", breed: "" }] }]) },
  crecheApi: { turmas: vi.fn(async () => null) },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";
import { AppointmentDetail } from "@/components/app/AppointmentDetail";

// O jsdom ainda não tem <dialog>.showModal().
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

// Segunda-feira 2030-01-07, 14h (horário local; o teste não depende do fuso).
const HOJE = new Date(2030, 0, 7, 14, 0, 0);
const at = (dia: number, h: number) => new Date(2030, 0, dia, h, 0).toISOString();
const base = { status: "confirmado", price: 0, notes: "", client: { id: "c", name: "Ana", phone: "11988887777" }, saleId: null, source: "balcao", withTransport: false, transportPrice: null, overCapacity: false, overCapacityBy: null, overCapacityAt: null, employee: null };
const diaria = (i: number, dia = 7) => ({ ...base, id: `d${i}-${dia}`, startsAt: at(dia, 7), endsAt: at(dia, 17), pet: { id: `p${i}`, name: `Pet ${i}`, species: "cao", breed: "" }, service: { id: "s1", name: "Diária", serviceLine: "creche", occupiesSlot: true, serviceKind: "creche" } });
const banho = { ...base, id: "b", employee: { id: "e1", name: "Lu" }, startsAt: at(7, 16), endsAt: at(7, 17), pet: { id: "pb", name: "Pingo", species: "gato", breed: "SRD" }, service: { id: "s3", name: "Banho", serviceLine: "banho", occupiesSlot: false, serviceKind: "banho" } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: HOJE });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");

describe("PET-244 · Semana com Dia todo por coluna", () => {
  it("8 pets distintos sem profissional: a faixa mostra o total só na coluna de segunda", async () => {
    state.list = [...Array.from({ length: 8 }, (_, i) => diaria(i)), { ...diaria(0), id: "repetido" }, banho] as unknown as Appointment[];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid-estadias")).toBeTruthy());
    const celulas = container.querySelectorAll(".week-grid-estadias .week-grid-estadia");
    expect(celulas.length).toBe(7);
    expect(celulas[0]!.textContent).toBe("8 pets na creche");
    for (let i = 1; i < 7; i++) expect(celulas[i]!.textContent).toBe("");
    // o cartão com horário continua na grade, dentro da coluna do próprio dia
    const cols = container.querySelectorAll(".week-grid .grid-body .col");
    expect(cols[0]!.querySelectorAll(".wk-appt").length).toBe(1);
    expect(container.querySelectorAll(".week-grid .wk-appt").length).toBe(1);
  });

  it("diária com profissional não entra na faixa nem na conta: vira cartão na coluna do dia", async () => {
    const comLu = { ...diaria(50), employee: { id: "e1", name: "Lu" } };
    state.list = [diaria(1), diaria(2), comLu] as unknown as Appointment[];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid-estadias")).toBeTruthy());
    const celulas = container.querySelectorAll(".week-grid-estadias .week-grid-estadia");
    expect(celulas[0]!.textContent).toBe("2 pets na creche");
    expect(container.querySelectorAll(".week-grid .grid-body .col")[0]!.querySelectorAll(".wk-appt").length).toBe(1);
  });

  it("semana sem pet de dia todo não mostra a faixa", async () => {
    state.list = [banho] as unknown as Appointment[];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid .wk-appt")).toBeTruthy());
    expect(container.querySelector(".week-grid-estadias")).toBeNull();
  });

  it("tocar na faixa abre a visão do dia daquele dia", async () => {
    state.list = [diaria(1, 9)] as unknown as Appointment[];
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelector(".week-grid-estadias")).toBeTruthy());
    const celulas = container.querySelectorAll(".week-grid-estadias .week-grid-estadia");
    expect(celulas[2]!.textContent).toBe("1 pet na creche"); // quarta
    fireEvent.click(celulas[2] as HTMLElement);
    await waitFor(() => expect(container.querySelector(".day-grid")).toBeTruthy());
    expect(container.querySelector(".nav-days h2")!.textContent).toContain("9");
  });

  it("nenhum cartão invade a coluna vizinha (CSS)", () => {
    expect(css("app.css")).toMatch(/\.week-grid \.col \{[^}]*overflow: hidden/);
  });
});

describe("PET-244 · horário passado", () => {
  it("às 14h o slot das 9h está desabilitado na grade do dia e o das 15h está livre", async () => {
    state.list = [];
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelector(".day-grid .slot")).toBeTruthy());
    const slot = (h: string) => container.querySelector(`.day-grid .slot[aria-label^="Agendar às ${h}"]`) as HTMLButtonElement;
    expect(slot("09:00").disabled).toBe(true);
    expect(slot("14:00").disabled).toBe(true);
    expect(slot("15:00").disabled).toBe(false);
  });

  it("em dia futuro o mesmo horário está livre", async () => {
    state.list = [];
    const { container, getByLabelText } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelector(".day-grid .slot")).toBeTruthy());
    fireEvent.click(getByLabelText("Próximo"));
    await waitFor(() => expect((container.querySelector('.day-grid .slot[aria-label^="Agendar às 09:00"]') as HTMLButtonElement).disabled).toBe(false));
  });

  async function abrirForm(hora: string, dia: string) {
    state.list = [];
    state.create.mockReset();
    state.create.mockResolvedValue({ id: "n", pet: { name: "Rex" }, startsAt: at(8, 9) });
    const r = render(<AgendaBoard />);
    await waitFor(() => expect(r.container.querySelector(".day-grid .slot")).toBeTruthy());
    fireEvent.click(r.getAllByRole("button", { name: "Agendar" })[0]!);
    fireEvent.click(await r.findByText("Ana"));
    fireEvent.click(await r.findByRole("button", { name: /Rex/ }));
    const doc = r.container.ownerDocument;
    fireEvent.change(doc.querySelector('input[type="date"]')!, { target: { value: dia } });
    fireEvent.change(doc.querySelector('input[type="time"]')!, { target: { value: hora } });
    fireEvent.submit(doc.querySelector("#appointment-form")!);
    return r;
  }

  it("o formulário recusa 9h de hoje e não chama a API", async () => {
    const r = await abrirForm("09:00", "2030-01-07");
    await waitFor(() => expect(document.querySelector("#appointment-form .error")?.textContent ?? "").toMatch(/já passou/));
    expect(state.create).not.toHaveBeenCalled();
  });

  it("o formulário aceita o mesmo horário em dia futuro", async () => {
    await abrirForm("09:00", "2030-01-08");
    await waitFor(() => expect(state.create).toHaveBeenCalled());
  });
});

describe("PET-244 · selos e modal de atendimento", () => {
  it("o CSS deixa os selos quebrarem linha e caberem em 320 px", () => {
    const app = css("app.css");
    const bloco = app.match(/\.status-pill,\s*\.pills-row \.badge,[^{]*\{([^}]*)\}/);
    expect(bloco).toBeTruthy();
    expect(bloco![1]).toContain("white-space: normal");
    expect(bloco![1]).toContain("max-width: 100%");
  });

  it("o modal mostra o emoji da espécie ao lado do pet e o telefone na linha do tutor", () => {
    const { getByText } = render(
      <AppointmentDetail appointment={{ ...banho, status: "pronto" } as unknown as Appointment} employees={[]} onClose={() => {}} onChanged={() => {}} />,
    );
    expect(getByText("Pronto para buscar")).toBeTruthy();
    const doc = document;
    const pet = Array.from(doc.querySelectorAll(".appt-detail dd")).find((d) => d.textContent?.includes("Pingo"))!;
    expect(pet.textContent).toContain("🐱");
    const tutor = doc.querySelector(".appt-detail dd.appt-tutor")!;
    expect(tutor.textContent).toContain("Ana");
    expect(tutor.textContent).toContain("(11) 98888-7777");
  });
});

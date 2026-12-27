import type { Hoje, HojePet, TurmasDay } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const api = vi.hoisted(() => ({
  hoje: vi.fn(),
  busca: vi.fn(),
  ready: vi.fn(),
  undo: vi.fn(),
  setTerm: vi.fn(),
  setSize: vi.fn(),
  entryPrep: vi.fn(),
  exitPrep: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

// O jsdom ainda não tem <dialog>.showModal(): a ficha abre em painel.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";
import { Lugares, lotText } from "@/components/creche/Lugares";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;
const pet = (over: Partial<HojePet>): HojePet => ({
  appointmentId: "a",
  petId: "p",
  petName: "Pet",
  breed: "SRD",
  ageText: "2 anos",
  tutorName: "Ana Lima",
  time: "09:00",
  vaccine: vac,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: "08:00",
  readyAt: null,
  departedAt: null,
  tutorPhone: "",
  allergies: "",
  notes: "",
  belongings: "",
  termSignedOn: null,
  vaccineOverride: null,
  turma: "pequenos",
  weightKg: 6,
  size: null,
  ...over,
});

const turmasDay: TurmasDay = {
  day: "2026-12-24",
  daycare: { used: 14, limit: 25 },
  turmas: [
    { turma: "filhotes", used: 4, limit: 5, pets: [{ petId: "f1", petName: "Pipoca" }, { petId: "f2", petName: "Amora" }] },
    { turma: "pequenos", used: 3, limit: 8, pets: [{ petId: "q1", petName: "Nina" }] },
    { turma: "medios", used: 2, limit: null, pets: [{ petId: "m1", petName: "Fred" }] },
    { turma: "grandes", used: 5, limit: 7, pets: [{ petId: "g1", petName: "Bento" }] },
  ],
  semTurma: [{ petId: "s1", petName: "Rex" }],
  hotel: { used: 2, limit: 6, pets: [{ petId: "h1", petName: "Mimi" }, { petId: "h2", petName: "Frida" }] },
};

const data: Hoje = {
  today: "2026-12-24",
  now: "2026-12-24T15:40:00.000Z",
  inside: 3,
  firstArrival: "08:00",
  lastArrival: null,
  expected: 0,
  nextExpected: null,
  slots: { used: 14, limit: 25 },
  boardingSlots: { used: 2, limit: 6 },
  vaccineProblems: { total: 0, expired: 0, soon: 0 },
  alert: null,
  arrivals: [],
  present: [
    pet({ appointmentId: "1", petId: "q1", petName: "Nina", turma: "pequenos" }),
    pet({ appointmentId: "2", petId: "g1", petName: "Bento", turma: "grandes", weightKg: 30 }),
    pet({ appointmentId: "3", petId: "s1", petName: "Rex", turma: null, weightKg: null }),
    pet({ appointmentId: "4", petId: "h1", petName: "Mimi", line: "hospedagem" }),
  ],
  ready: [],
  departed: [],
  left: 0,
  nextDays: [],
  vaccinesToRenew: { total: 0, names: [] },
  turmas: turmasDay,
};

beforeEach(() => {
  api.hoje.mockResolvedValue(data);
  api.setSize.mockResolvedValue({ petId: "s1", turma: "medios" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-120 · 'Sem turma' no quadro Hoje", () => {
  it("sem nenhuma turma em uso, não há placa de grupo (nem 'Sem turma') e os pets seguem listados", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      present: [pet({ appointmentId: "9", petId: "s9", petName: "Rex", turma: null, weightKg: null })],
    });
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Rex");
    const placas = [...container.querySelectorAll(".turma-plate")].map((e) => e.textContent ?? "");
    expect(placas.some((t) => t.startsWith("Sem turma"))).toBe(false);
  });

  it("com turma em uso, 'Sem turma' vem no fim da coluna, neutra e sem o ícone da creche", async () => {
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Rex");
    // Um pet por grupo: o porte vira texto no cartão, sem placa (PET-139).
    const sem = [...container.querySelectorAll(".quadro-porte")].find((e) => e.textContent === "Sem turma")!;
    expect(sem).toBeTruthy();
    // Na coluna "Na casa": Pequenos, Grandes, Hotel e só depois Sem turma.
    const coluna = sem.closest(".quadro-col")!;
    const nomes = [...coluna.querySelectorAll(".quadro-porte")].map((e) => e.textContent ?? "");
    expect(nomes.at(-1)).toBe("Sem turma");
    expect(coluna.querySelector(".turma-plate")).toBeNull();
  });
});

describe("PET-120 · placas de turma no quadro Hoje", () => {
  it("separa a creche por turma, com 'Sem turma' e o hotel, cada placa com a contagem escrita", async () => {
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Nina");
    // Com um pet só no grupo não há placa: o porte aparece como texto no cartão (PET-139).
    const portes = [...container.querySelectorAll(".quadro-porte")].map((e) => e.textContent);
    expect(portes).toContain("Pequenos");
    expect(portes).toContain("Grandes");
    expect(portes).toContain("Sem turma");
    // PET-156: o serviço aparece só na faixa do cartão; o grupo de hotel não ganha rótulo de porte.
    expect(portes).not.toContain("Hotel");
    expect(container.querySelector(".turma-plate")).toBeNull();
  });

  it("pet sem turma abre a ficha com a dica e corrige pelo porte ou pelo peso", async () => {
    render(<HojeCreche />);
    fireEvent.click((await screen.findAllByText("Rex"))[0]!);
    // Recolhido: uma linha só, "Turma: sem turma · Definir", sem seletor nem botão de salvar.
    const linha = await screen.findByRole("group", { name: "Turma de Rex" });
    expect(linha.textContent).toContain("Turma: sem turma");
    expect(screen.queryByRole("button", { name: "Salvar turma" })).toBeNull();
    fireEvent.click(within(linha).getByRole("button", { name: "Definir" }));
    const fix = await screen.findByRole("group", { name: "Turma de Rex" });
    expect(within(fix).getByText("sem turma")).toBeTruthy();
    expect(within(fix).getByText("Com o peso, a turma é sugerida pelo porte.")).toBeTruthy();
    fireEvent.change(within(fix).getByLabelText("Peso (kg)"), { target: { value: "14,5" } });
    fireEvent.click(within(fix).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("s1", { weightKg: 14.5 }));
    await waitFor(() => expect(toast).not.toHaveBeenCalledWith(expect.stringMatching(/erro/i), "error"));
  });

  it("recusa peso fora da faixa e escolhe a turma sem peso", async () => {
    render(<HojeCreche />);
    fireEvent.click((await screen.findAllByText("Rex"))[0]!);
    fireEvent.click(within(await screen.findByRole("group", { name: "Turma de Rex" })).getByRole("button", { name: "Definir" }));
    const fix = await screen.findByRole("group", { name: "Turma de Rex" });
    fireEvent.change(within(fix).getByLabelText("Peso (kg)"), { target: { value: "900" } });
    expect(within(fix).getByText("Use um peso entre 0,1 e 150 kg.")).toBeTruthy();
    expect((within(fix).getByRole("button", { name: "Salvar turma" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(fix).getByLabelText("Peso (kg)"), { target: { value: "" } });
    fireEvent.change(within(fix).getByLabelText("Escolher a turma"), { target: { value: "medio" } });
    fireEvent.click(within(fix).getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("s1", { size: "medio" }));
  });
});

describe("PET-120 · lugares por turma e hotel (desenho 02 · Agenda do dia)", () => {
  it("mostra Creche 14 de 25 lugares, as quatro turmas com 'x de y' e o hotel", () => {
    render(<Lugares data={turmasDay} onChanged={() => {}} />);
    expect(screen.getByText("14 de 25 lugares")).toBeTruthy();
    const nomes = [...document.querySelectorAll(".lugares-turma-cab strong")].map((e) => e.textContent);
    expect(nomes).toEqual(["Filhotes", "Pequenos", "Médios", "Grandes"]);
    expect(screen.getByText("4 de 5")).toBeTruthy();
    expect(screen.getByText("3 de 8")).toBeTruthy();
    expect(screen.getByText("5 de 7")).toBeTruthy();
    expect(screen.getByText("2 de 6 casinhas")).toBeTruthy();
    // PET-142: cada pet do hotel é um chip clicável com o retrato dele
    const mimi = screen.getByRole("link", { name: /Mimi/ });
    expect(mimi.getAttribute("href")).toMatch(/^\/app\/clientes\/ficha\/?\?id=/);
    expect(mimi.querySelector("svg.pet-portrait")?.getAttribute("width")).toBe("34");
    expect(screen.getByRole("link", { name: /Frida/ })).toBeTruthy();
  });

  it("turma sem lotação definida só conta os pets e não inventa limite", () => {
    expect(lotText(2, null)).toBe("2 pets");
    expect(lotText(1, null)).toBe("1 pet");
    expect(lotText(4, 5)).toBe("4 de 5");
    render(<Lugares data={turmasDay} onChanged={() => {}} />);
    expect(screen.getByText("2 pets")).toBeTruthy();
  });

  it("a diferença de tamanho entre os cachorros é visível: filhote menor que pequeno, médio, grande", () => {
    const { container } = render(<Lugares data={turmasDay} onChanged={() => {}} />);
    const alturas = [...container.querySelectorAll(".lugares-turma")].map((li) =>
      Number(li.querySelector("svg.dog-by-size")?.getAttribute("height")),
    );
    expect(alturas).toHaveLength(4);
    expect(alturas[0]!).toBeLessThan(alturas[1]!);
    expect(alturas[1]!).toBeLessThan(alturas[2]!);
    expect(alturas[2]!).toBeLessThan(alturas[3]!);
  });

  it("pets sem turma aparecem à parte e se corrigem ali", async () => {
    const changed = vi.fn();
    render(<Lugares data={turmasDay} onChanged={changed} />);
    expect(screen.getByText("Sem turma · 1")).toBeTruthy();
    fireEvent.click(screen.getByText("Rex"));
    fireEvent.change(screen.getByLabelText("Escolher a turma"), { target: { value: "medio" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("s1", { size: "medio" }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith("Rex ficou na turma Médios."));
  });
});

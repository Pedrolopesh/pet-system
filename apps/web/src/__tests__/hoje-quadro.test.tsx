import type { Hoje, HojePet } from "@petsystem/contracts";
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
  entryPrep: vi.fn(),
  exitPrep: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

import { HojeCreche } from "@/components/creche/Hoje";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: "2027-03-10", days: 80 } as const;
const expired = {
  state: "vencida",
  label: "Vacina vencida",
  vaccine: "Antirrábica",
  dueDay: "2026-11-01",
  days: -20,
} as const;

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
  arrivedAt: null,
  readyAt: null,
  departedAt: null,
  tutorPhone: "(11) 95555-0142",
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

const data: Hoje = {
  turmas: { day: "2026-12-24", daycare: { used: 3, limit: 9 }, turmas: [], semTurma: [], hotel: { used: 1, limit: 5, pets: [] } },
  today: "2026-12-24",
  now: "2026-12-24T15:40:00.000Z",
  inside: 3,
  firstArrival: "08:00",
  lastArrival: null,
  expected: 2,
  nextExpected: null,
  slots: { used: 3, limit: 9 },
  boardingSlots: { used: 1, limit: 5 },
  vaccineProblems: { total: 1, expired: 1, soon: 0 },
  alert: null,
  arrivals: [
    pet({ appointmentId: "a1", petId: "p1", petName: "Kiko", time: "12:55" }),
    pet({ appointmentId: "a2", petId: "p2", petName: "Fred", vaccine: expired }),
  ],
  present: [
    pet({
      appointmentId: "a3",
      petId: "p3",
      petName: "Pipoca",
      arrivedAt: "08:10",
      allergies: "frango",
      belongings: "2 guias e ração",
      termSignedOn: "2026-12-02",
    }),
  ],
  ready: [pet({ appointmentId: "a4", petId: "p4", petName: "Jade", arrivedAt: "08:00", readyAt: "12:30" })],
  departed: [
    pet({
      appointmentId: "a5",
      petId: "p5",
      petName: "Kiara",
      arrivedAt: "07:50",
      readyAt: "11:40",
      departedAt: "11:50",
    }),
  ],
  left: 1,
  nextDays: [
    { day: "2026-12-25", daycare: { used: 0, limit: 0 }, boarding: { used: 2, limit: 5 }, closed: true, baths: 0 },
    { day: "2026-12-26", daycare: { used: 5, limit: 9 }, boarding: { used: 2, limit: 5 }, closed: false, baths: 4 },
    { day: "2026-12-27", daycare: { used: 1, limit: 9 }, boarding: { used: 1, limit: 5 }, closed: false, baths: 4 },
    { day: "2026-12-28", daycare: { used: 7, limit: 9 }, boarding: { used: 1, limit: 5 }, closed: false, baths: 4 },
    { day: "2026-12-29", daycare: { used: 8, limit: 9 }, boarding: { used: 3, limit: 5 }, closed: false, baths: 4 },
    { day: "2026-12-30", daycare: { used: 6, limit: 9 }, boarding: { used: 3, limit: 5 }, closed: false, baths: 4 },
    { day: "2026-12-31", daycare: { used: 4, limit: 9 }, boarding: { used: 5, limit: 5 }, closed: false, baths: 4 },
  ],
  vaccinesToRenew: { total: 2, names: ["Fred", "Bob"] },
};

beforeEach(() => {
  api.hoje.mockResolvedValue(data);
  api.ready.mockResolvedValue({ appointmentId: "a3" });
  api.undo.mockResolvedValue({ appointmentId: "a3" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** A hora do resumo segue o fuso de quem abre a tela; o teste usa o mesmo fuso. */
const hora = new Date(data.now).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const coluna = (nome: string) => screen.getByRole("region", { name: new RegExp(`^${nome}`) });

describe("Hoje · quadro do dia (desenho 01 · Painel do dia)", () => {
  it("mostra as quatro colunas do desenho, a ficha, próximos dias e vacinas para renovar", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    for (const t of ["A caminho", "Na casa", "Pronto para sair", "Já foi"]) expect(coluna(t)).toBeTruthy();
    expect(screen.getByText("Ficha do pet")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Quinta, 24 de dezembro" })).toBeTruthy();
    expect(screen.getByText(`Às ${hora}: 2 a caminho, 3 na casa. Ainda cabem 6 na creche e 4 no hotel.`)).toBeTruthy();
    expect(screen.getByText("Próximos dias")).toBeTruthy();
    expect(screen.getByText("Creche fechada")).toBeTruthy();
    expect(screen.getByText("Vacinas para renovar")).toBeTruthy();
    expect(screen.getByText("2 pets, entre eles Fred, Bob.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Avisar os tutores" }).getAttribute("href")).toBe("/app/vacinas/");
    expect(screen.getByRole("link", { name: /Escrever no diário/ })).toBeTruthy();
  });

  it("cada pet fica só na coluna do seu passo e quem chegou não aparece em A caminho", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(within(coluna("A caminho")).getByText("Kiko")).toBeTruthy();
    expect(within(coluna("A caminho")).queryByText("Pipoca")).toBeNull();
    expect(within(coluna("Na casa")).getByText("Pipoca")).toBeTruthy();
    expect(within(coluna("Pronto para sair")).getByText("Jade")).toBeTruthy();
    expect(within(coluna("Já foi")).getByText("Kiara")).toBeTruthy();
    // o motivo vem escrito, não só pela cor
    expect(within(coluna("A caminho")).getByText("Vacina vencida")).toBeTruthy();
    expect(within(coluna("A caminho")).getByText("chega 12:55")).toBeTruthy();
    expect(within(coluna("Já foi")).getByText("saiu às 11:50")).toBeTruthy();
  });

  it("a ficha mostra vacinas, termo, pertences e alergia do que já existe", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Pipoca/ }));
    const ficha = screen.getByRole("complementary", { name: "Ficha de Pipoca" });
    expect(within(ficha).getByText("Vacinas em dia")).toBeTruthy();
    expect(within(ficha).getByText("Termo assinado")).toBeTruthy();
    expect(within(ficha).getByText("em 02/12")).toBeTruthy();
    expect(within(ficha).getByText("2 guias e ração")).toBeTruthy();
    expect(within(ficha).getByText("Alergia: frango")).toBeTruthy();
  });

  it("na casa: marcar pronto chama a API e desfazer entrada fica à mão", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Pipoca/ }));
    fireEvent.click(screen.getByRole("button", { name: "Marcar pronto para sair" }));
    await waitFor(() => expect(api.ready).toHaveBeenCalledWith("a3"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Pipoca está pronto para sair.", "ok"));
    fireEvent.click(await screen.findByRole("button", { name: /^Pipoca/ }));
    fireEvent.click(screen.getByRole("button", { name: "Desfazer entrada" }));
    await waitFor(() => expect(api.undo).toHaveBeenCalledWith("a3", "entrada"));
  });

  it("pronto e já foi têm a saída e o desfazer certos", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Jade/ }));
    expect(screen.getByRole("button", { name: "Dar saída" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer pronto" }));
    await waitFor(() => expect(api.undo).toHaveBeenCalledWith("a4", "pronto"));
    fireEvent.click(await screen.findByRole("button", { name: /^Kiara/ }));
    fireEvent.click(screen.getByRole("button", { name: "Desfazer saída" }));
    await waitFor(() => expect(api.undo).toHaveBeenCalledWith("a5", "saida"));
  });

  it("sem termo, registra a data na ficha; a caminho oferece Dar entrada", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Kiko/ }));
    expect(screen.getByRole("button", { name: "Dar entrada" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Registrar termo" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Termo assinado em"), { target: { value: "2026-12-02" } });
    api.setTerm.mockResolvedValue({ petId: "p1" });
    fireEvent.click(screen.getByRole("button", { name: "Registrar termo" }));
    await waitFor(() => expect(api.setTerm).toHaveBeenCalledWith("p1", "2026-12-02"));
  });

  it("sem dado não inventa: sem limite de hotel o resumo só fala da creche", async () => {
    api.hoje.mockResolvedValue({ ...data, boardingSlots: { used: 0, limit: null } });
    render(<HojeCreche />);
    expect(await screen.findByText(`Às ${hora}: 2 a caminho, 3 na casa. Ainda cabem 6 na creche.`)).toBeTruthy();
  });
});

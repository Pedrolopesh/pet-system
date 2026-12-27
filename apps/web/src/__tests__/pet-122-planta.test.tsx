import { DEFAULT_ROOMS, type Hoje, type HojePet } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
let allowed = true;
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => allowed }) }));

const api = vi.hoisted(() => ({
  hoje: vi.fn(),
  busca: vi.fn(),
  moveRoom: vi.fn(),
  savePlanta: vi.fn(),
  resetPlanta: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";
import { buildPlanta, countText, plantaTotal } from "@/lib/planta";
import { splitArrivals } from "@/components/creche/Quadro";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;
const expired = { state: "vencida", label: "Vacina vencida", vaccine: "V10", dueDay: "2026-01-01", days: -300 } as const;

const mk = (id: string, name: string, extra: Partial<HojePet> = {}): HojePet => ({
  appointmentId: `a-${id}`,
  petId: `p-${id}`,
  petName: name,
  breed: "SRD",
  ageText: "2 anos",
  tutorName: "Ana",
  time: "08:00",
  vaccine: vac,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: "08:10",
  readyAt: null,
  departedAt: null,
  tutorPhone: "",
  allergies: "",
  notes: "",
  belongings: "",
  termSignedOn: "2026-01-01",
  vaccineOverride: null,
  turma: "grandes",
  weightKg: 25,
  size: null,
  roomKey: null,
  ...extra,
});

const base: Hoje = {
  turmas: { day: "2026-12-24", daycare: { used: 7, limit: 12 }, turmas: [], semTurma: [], hotel: { used: 1, limit: 6, pets: [] } },
  today: "2026-12-24",
  now: "2026-12-24T15:40:00.000Z",
  inside: 0,
  firstArrival: null,
  lastArrival: null,
  expected: 0,
  nextExpected: null,
  slots: { used: 7, limit: 12 },
  boardingSlots: { used: 1, limit: 6 },
  vaccineProblems: { total: 0, expired: 0, soon: 0 },
  alert: null,
  arrivals: [mk("c1", "Luna", { time: "23:50", arrivedAt: null, turma: "pequenos" })],
  present: [
    mk("1", "Simba"),
    mk("2", "Maya", { turma: "medios" }),
    mk("3", "Bidu", { turma: "pequenos" }),
    mk("4", "Pipoca", { turma: "filhotes" }),
    mk("5", "Mimi", { line: "hospedagem", turma: null }),
    mk("6", "Paçoca", { line: "banho", turma: null }),
    mk("7", "Zeca", { turma: null, vaccine: expired }),
    mk("8", "Chico", { roomKey: "pequenos" }),
  ],
  ready: [mk("r1", "Thor", { readyAt: "12:30" })],
  departed: [],
  left: 0,
  nextDays: [],
  vaccinesToRenew: { total: 0, names: [] },
  planta: { rooms: DEFAULT_ROOMS, custom: false },
};

beforeEach(() => {
  allowed = true;
  api.hoje.mockResolvedValue(base);
  api.moveRoom.mockResolvedValue({ appointmentId: "a-1", roomKey: "pequenos" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const abrirPlanta = async () => {
  render(<HojeCreche />);
  await screen.findAllByText("Simba");
  fireEvent.click(screen.getByRole("button", { name: /Planta/ }));
  return screen.findByTestId("planta");
};

describe("PET-122 · posicionamento na planta", () => {
  it("põe cada pet no cômodo da turma ou do serviço e respeita o cômodo escolhido pela equipe", () => {
    const p = buildPlanta(base, []);
    const names = (k: string) => p.rooms.find((v) => v.room.key === k)!.pets.map((x) => x.petName);
    expect(names("patio")).toEqual(["Simba", "Maya"]);
    expect(names("pequenos")).toEqual(["Bidu", "Chico"]);
    expect(names("filhotes")).toEqual(["Pipoca"]);
    expect(names("hotel")).toEqual(["Mimi"]);
    expect(names("banho")).toEqual(["Paçoca"]);
    expect(p.soltos.map((x) => x.petName)).toEqual(["Zeca"]);
    expect(p.prontos.map((x) => x.petName)).toEqual(["Thor"]);
  });

  it("a planta mostra os mesmos pets do quadro: na casa, prontos e na porta", () => {
    const porta = [mk("d1", "Nina", { arrivedAt: null })];
    const p = buildPlanta({ ...base, arrivals: [...base.arrivals, ...porta] }, porta);
    expect(plantaTotal(p)).toBe(base.present.length + base.ready.length + porta.length);
    const { caminho, porta: naPorta } = splitArrivals(base);
    expect(caminho.length + naPorta.length).toBe(base.arrivals.length);
  });

  it("conta lugares: 'x de y lugares', hotel pelas vagas de hospedagem e sem número só o total", () => {
    const p = buildPlanta(base, []);
    const v = (k: string) => p.rooms.find((r) => r.room.key === k)!;
    expect(countText(v("patio"))).toBe("2 de 12 lugares");
    expect(v("patio").free).toBe(9);
    expect(countText(v("hotel"))).toBe("1 de 6");
    const semNumero = buildPlanta({ ...base, planta: { custom: true, rooms: [{ ...DEFAULT_ROOMS[0]!, capacity: null }] } }, []);
    expect(countText(semNumero.rooms[0]!)).toBe("3 pets");
  });

  it("passou do número de lugares: mostra quantos estão acima, nunca negativo", () => {
    const apertado = { ...base, planta: { custom: true, rooms: [{ ...DEFAULT_ROOMS[0]!, capacity: 1 }] } };
    const v = buildPlanta(apertado, []).rooms[0]!;
    expect(v.free).toBe(0);
    expect(v.over).toBe(2);
  });

  it("sem configurar usa o modelo pronto; sem cômodo para a turma, o pet fica solto para a equipe escolher", () => {
    expect(buildPlanta({ ...base, planta: undefined }, []).rooms.map((r) => r.room.name)).toEqual(DEFAULT_ROOMS.map((r) => r.name));
    const soPatioDeGrandes = { ...base, planta: { custom: true, rooms: [{ ...DEFAULT_ROOMS[0]!, turmas: ["grandes" as const] }] } };
    const p = buildPlanta(soPatioDeGrandes, []);
    expect(p.rooms[0]!.pets.map((x) => x.petName)).toEqual(["Simba", "Chico"]);
    expect(p.soltos.map((x) => x.petName)).toContain("Maya");
  });
});

describe("PET-122 · tela Hoje, visão Planta (desenho 04)", () => {
  it("o controle Quadro | Planta troca a visão e o Quadro continua sendo o principal", async () => {
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Simba");
    const group = screen.getByRole("group", { name: "Como ver o dia" });
    const [quadro, planta] = within(group).getAllByRole("button");
    expect(quadro!.textContent).toContain("Quadro");
    expect(quadro!.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("[data-testid=quadro]")).toBeTruthy();
    fireEvent.click(planta!);
    expect(planta!.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("[data-testid=quadro]")).toBeNull();
    expect(screen.getByTestId("planta")).toBeTruthy();
  });

  it("mostra os blocos e textos do desenho: título, legenda, cômodos, contagens, cômodo aberto e rua", async () => {
    await abrirPlanta();
    expect(screen.getByRole("heading", { name: "Onde está cada pet" })).toBeTruthy();
    expect(screen.getByText("está aqui")).toBeTruthy();
    expect(screen.getByText("lugar livre")).toBeTruthy();
    for (const n of ["Pátio", "Pequenos", "Filhotes", "Banho", "Hotel", "Recepção", "Consultório"])
      expect(screen.getByRole("region", { name: n })).toBeTruthy();
    expect(screen.getByText("2 de 12 lugares")).toBeTruthy();
    expect(screen.getByText("1 de 6")).toBeTruthy();
    expect(screen.getByText("Prontos para sair")).toBeTruthy();
    expect(screen.getByText("Na porta, esperando")).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Cômodo aberto" }).length).toBeGreaterThan(0);
    expect(screen.getByText("Cabem mais 9")).toBeTruthy();
    expect(screen.getByText("Médios e Grandes")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mover pets do pátio/ })).toBeTruthy();
    expect(screen.getByText("Escrever no diário da turma")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /A caminho/ })).toBeTruthy();
    expect(screen.getByText("Luna 23h50")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver no quadro" })).toBeTruthy();
  });

  it("vacina vencida tem ícone e texto, não só cor", async () => {
    await abrirPlanta();
    const zeca = screen.getAllByText("Zeca")[0]!;
    const aviso = zeca.closest(".cs")!.querySelector(".cs-aviso.erro")!;
    expect(aviso.textContent).toContain("Vacina vencida");
    expect(aviso.querySelector("svg")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Zeca, sem cômodo, vacina vencida/ })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Sem cômodo" })).toBeTruthy();
  });

  it("mover tocando no pet e depois no cômodo de destino", async () => {
    await abrirPlanta();
    fireEvent.click(screen.getByRole("button", { name: /^Simba, Pátio/ }));
    expect(screen.getByRole("status").textContent).toContain("Simba escolhido");
    // o cômodo onde ele já está não oferece "levar para cá"
    expect(screen.queryByRole("button", { name: "Levar Simba para Pátio" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Levar Simba para Filhotes" }));
    await waitFor(() => expect(api.moveRoom).toHaveBeenCalledWith("a-1", "filhotes"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Simba foi para Filhotes.", "ok"));
  });

  it("há sempre a lista equivalente: todos os pets com um seletor para levar a outro cômodo", async () => {
    await abrirPlanta();
    const tabela = screen.getByRole("table");
    expect(within(tabela).getAllByRole("row")).toHaveLength(1 + base.present.length);
    const sel = within(tabela).getByLabelText("Levar Maya para") as HTMLSelectElement;
    expect(sel.value).toBe("patio");
    fireEvent.change(sel, { target: { value: "banho" } });
    await waitFor(() => expect(api.moveRoom).toHaveBeenCalledWith("a-2", "banho"));
    // quem está sem cômodo aparece como tal e pode ser levado
    const zeca = within(tabela).getByLabelText("Levar Zeca para") as HTMLSelectElement;
    expect(zeca.value).toBe("");
    expect(within(tabela).getAllByText("Sem cômodo").length).toBeGreaterThan(0);
  });

  it("erro ao mover avisa e não derruba a tela", async () => {
    api.moveRoom.mockRejectedValueOnce(new Error("falhou"));
    await abrirPlanta();
    fireEvent.change(within(screen.getByRole("table")).getByLabelText("Levar Maya para"), { target: { value: "banho" } });
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(screen.getByTestId("planta")).toBeTruthy();
  });

  it("outro dia: a planta só mostra, sem mover, com o aviso", async () => {
    api.hoje.mockResolvedValue({ ...base, isToday: false });
    await abrirPlanta();
    expect(screen.getByText(/A planta mostra o dia de hoje/)).toBeTruthy();
    expect((within(screen.getByRole("table")).getByLabelText("Levar Maya para") as HTMLSelectElement).disabled).toBe(true);
  });

  it("dia sem ninguém na casa mostra o estado vazio dentro do layout", async () => {
    api.hoje.mockResolvedValue({ ...base, present: [], ready: [], arrivals: [] });
    render(<HojeCreche />);
    await screen.findByText(/Quinta/);
    fireEvent.click(screen.getByRole("button", { name: /Planta/ }));
    expect(await screen.findByText("Ninguém na casa agora.")).toBeTruthy();
    expect(screen.getByText("Ninguém a caminho.")).toBeTruthy();
  });

  it("'Ver no quadro' volta ao Quadro", async () => {
    await abrirPlanta();
    fireEvent.click(screen.getByRole("button", { name: "Ver no quadro" }));
    expect(screen.queryByTestId("planta")).toBeNull();
  });
});

describe("PET-122 · cômodos configuráveis", () => {
  const abrir = async () => {
    await abrirPlanta();
    fireEvent.click(screen.getByRole("button", { name: /Configurar cômodos/ }));
    return screen.getByRole("dialog", { name: "Configurar cômodos", hidden: true });
  };

  it("dono e gerente veem 'Configurar cômodos'; os demais não", async () => {
    allowed = false;
    await abrirPlanta();
    expect(screen.queryByRole("button", { name: /Configurar cômodos/ })).toBeNull();
  });

  it("parte do modelo pronto, salva a troca de nome e de lugares", async () => {
    api.savePlanta.mockResolvedValue({ custom: true, rooms: [] });
    const dlg = await abrir();
    expect(within(dlg).getByText(/modelo pronto/)).toBeTruthy();
    const nomes = within(dlg).getAllByLabelText("Nome do cômodo") as HTMLInputElement[];
    expect(nomes.map((n) => n.value)).toEqual(DEFAULT_ROOMS.map((r) => r.name));
    fireEvent.change(nomes[0]!, { target: { value: "Quintal" } });
    fireEvent.change(within(dlg).getAllByLabelText(/Lugares/)[0]!, { target: { value: "20" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Salvar cômodos" }));
    await waitFor(() => expect(api.savePlanta).toHaveBeenCalled());
    const sent = api.savePlanta.mock.calls[0]![0].rooms;
    expect(sent[0]).toMatchObject({ key: "patio", name: "Quintal", capacity: 20 });
    expect(sent).toHaveLength(DEFAULT_ROOMS.length);
  });

  it("não deixa salvar com dois cômodos de mesmo nome e permite adicionar e remover", async () => {
    const dlg = await abrir();
    const nomes = within(dlg).getAllByLabelText("Nome do cômodo");
    fireEvent.change(nomes[1]!, { target: { value: "pátio" } });
    expect(within(dlg).getByRole("alert").textContent).toContain("mesmo nome");
    expect((within(dlg).getByRole("button", { name: "Salvar cômodos" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dlg).getAllByRole("button", { name: /Remover pátio/i })[1]!);
    expect(within(dlg).queryByRole("alert")).toBeNull();
    fireEvent.click(within(dlg).getByRole("button", { name: /Adicionar cômodo/ }));
    expect(within(dlg).getAllByLabelText("Nome do cômodo")).toHaveLength(DEFAULT_ROOMS.length);
  });

  it("com planta própria oferece voltar ao modelo pronto", async () => {
    api.hoje.mockResolvedValue({ ...base, planta: { custom: true, rooms: DEFAULT_ROOMS } });
    api.resetPlanta.mockResolvedValue({ custom: false, rooms: DEFAULT_ROOMS });
    const dlg = await abrir();
    fireEvent.click(within(dlg).getByRole("button", { name: "Voltar ao modelo pronto" }));
    // PET-131: pede confirmação antes de apagar a configuração.
    fireEvent.click(within(dlg).getByRole("button", { name: "Sim, voltar ao modelo" }));
    await waitFor(() => expect(api.resetPlanta).toHaveBeenCalled());
  });
});

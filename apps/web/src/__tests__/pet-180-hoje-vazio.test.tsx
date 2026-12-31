import type { EntryPrep, Hoje, HojePet } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const api = vi.hoisted(() => ({
  hoje: vi.fn(),
  busca: vi.fn(),
  entryPrep: vi.fn(),
  entry: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;
const expired = {
  state: "vencida",
  label: "Antirrábica vencida",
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
  time: "08:00",
  vaccine: vac,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: null,
  readyAt: null,
  departedAt: null,
  tutorPhone: "",
  allergies: "",
  notes: "",
  belongings: "",
  termSignedOn: "2026-12-02",
  vaccineOverride: null,
  turma: "pequenos",
  weightKg: 6,
  size: null,
  ...over,
});

const data: Hoje = {
  turmas: { day: "2026-12-24", daycare: { used: 0, limit: 9 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 5, pets: [] } },
  today: "2026-12-24",
  now: "2026-12-24T10:00:00.000Z",
  inside: 0,
  firstArrival: "08:00",
  lastArrival: null,
  expected: 3,
  nextExpected: null,
  slots: { used: 0, limit: 9 },
  boardingSlots: { used: 0, limit: 5 },
  vaccineProblems: { total: 1, expired: 1, soon: 0 },
  alert: null,
  arrivals: [
    pet({ appointmentId: "a1", petId: "p1", petName: "Kiko", tutorName: "Ana Lima", time: "08:00", vaccine: expired }),
    pet({ appointmentId: "a2", petId: "p2", petName: "Fred", tutorName: "Davi Prado", time: "09:30", line: "hospedagem" }),
    pet({ appointmentId: "a3", petId: "p3", petName: "Luna", tutorName: "Eva Souza", time: "10:15", line: "banho" }),
  ],
  present: [],
  ready: [],
  departed: [],
  left: 0,
  nextDays: [],
  vaccinesToRenew: { total: 0, names: [] },
  isToday: true,
  van: null,
};

const prep = (over: Partial<EntryPrep> = {}): EntryPrep => ({
  petId: "p1",
  appointmentId: "a1",
  pet: { name: "Kiko", breed: "SRD", line: "creche", tutorName: "Ana Lima", tutorPhone: "" },
  vaccine: expired,
  reserved: true,
  slots: { used: 0, limit: 9 },
  balance: null,
  bringers: [{ kind: "tutor", name: "Ana Lima", label: "Tutor" }],
  suggestedTime: "08:00",
  blockExpiredVaccine: false,
  ...over,
});

beforeEach(() => {
  api.hoje.mockResolvedValue(data);
  api.busca.mockResolvedValue([]);
  api.entryPrep.mockResolvedValue(prep());
  api.entry.mockResolvedValue({ appointmentId: "a1", balanceBefore: null, balanceAfter: null, received: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-180 · Hoje antes da chegada (01b) e busca sem resultado (01d)", () => {
  it("01b: com 3 esperados e ninguém na casa, lista hora, pet, tutor e serviço e destaca Registrar entrada", async () => {
    render(<HojeCreche />);
    const vazio = await screen.findByTestId("estado-vazio-01b");
    expect(within(vazio).getByText("Nenhum pet chegou ainda")).toBeTruthy();
    expect(within(vazio).getByText(/0 na casa agora/)).toBeTruthy();
    for (const nome of ["Kiko", "Fred", "Luna"]) expect(within(vazio).getByText(nome)).toBeTruthy();
    expect(within(vazio).getByText(/Ana Lima · Creche/)).toBeTruthy();
    expect(within(vazio).getByText(/Davi Prado · Hotel/)).toBeTruthy();
    expect(within(vazio).getByText(/Eva Souza · Banho/)).toBeTruthy();
    expect(within(vazio).getByText("08:00")).toBeTruthy();
    expect(within(vazio).getByRole("button", { name: "Registrar entrada" })).toBeTruthy();
    // O resumo do topo também mostra zero na casa.
    expect(screen.getByText(/^Às \d+h\d\d, 0 na casa\./)).toBeTruthy();
  });

  it("01b não aparece quando 1 atendimento está em atendimento (presente na casa)", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      present: [pet({ appointmentId: "a9", petId: "p9", petName: "Pipoca", arrivedAt: "08:10" })],
      inside: 1,
      slots: { used: 1, limit: 9 },
    });
    render(<HojeCreche />);
    await screen.findByText("Pipoca");
    expect(screen.queryByTestId("estado-vazio-01b")).toBeNull();
  });

  it("01b não aparece em outro dia, mesmo sem ninguém na casa", async () => {
    api.hoje.mockResolvedValue({ ...data, today: "2026-12-25", isToday: false });
    render(<HojeCreche />);
    await screen.findByText("Kiko");
    expect(screen.queryByTestId("estado-vazio-01b")).toBeNull();
  });

  it("Registrar entrada abre a entrada do PET-53 e, com vacina vencida, pede a confirmação do PET-67", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar entrada" }));
    await waitFor(() => expect(api.entryPrep).toHaveBeenCalledWith("p1", "a1"));
    const gaveta = await screen.findByRole("dialog", { name: "Registrar entrada" });
    expect(within(gaveta).getByText("Antirrábica vencida desde 01/11 (há 20 dias)")).toBeTruthy();
    expect(within(gaveta).getByText("Carteira conferida")).toBeTruthy();
    expect(within(gaveta).getByText("Entrar mesmo assim")).toBeTruthy();
    expect(within(gaveta).getByText("Não receber hoje")).toBeTruthy();
  });

  it("PET-207: sem ninguém esperado hoje o 01b não aparece", async () => {
    api.hoje.mockResolvedValue({ ...data, arrivals: [], expected: 0 });
    render(<HojeCreche />);
    await waitFor(() => expect(api.hoje).toHaveBeenCalled());
    const livre = await screen.findByTestId("agenda-livre");
    expect(within(livre).getByText("Agenda livre pelo resto do dia")).toBeTruthy();
    expect(screen.queryByTestId("estado-vazio-01b")).toBeNull();
  });

  it("PET-207: com esperados o 01b aparece com a lista e 'Abrir agenda' leva a /app/agenda/, sem 'Agenda livre'", async () => {
    render(<HojeCreche />);
    const vazio = await screen.findByTestId("estado-vazio-01b");
    expect(within(vazio).getAllByRole("listitem")).toHaveLength(3);
    expect(within(vazio).getByRole("link", { name: "Abrir agenda" }).getAttribute("href")).toMatch(/^\/app\/agenda\/?$/);
    expect(screen.queryByTestId("agenda-livre")).toBeNull();
    // não é rota nova: só o link para a agenda existente, sem botão de agendar
    expect(within(vazio).queryByRole("button", { name: /Agendar/ })).toBeNull();
  });

  it("PET-207: com 1 pronto para buscar o 01b não aparece", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      ready: [pet({ appointmentId: "a8", petId: "p8", petName: "Mel", arrivedAt: "08:10", readyAt: "09:00" })],
    });
    render(<HojeCreche />);
    await screen.findByText("Mel");
    expect(screen.queryByTestId("estado-vazio-01b")).toBeNull();
    expect(screen.queryByTestId("agenda-livre")).toBeNull();
  });

  it("PET-181 · 02b: vacina vencida mostra nome e data e a entrada só segue com a confirmação", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar entrada" }));
    const gaveta = await screen.findByRole("dialog", { name: "Registrar entrada" });
    await within(gaveta).findByText("Antirrábica vencida desde 01/11 (há 20 dias)");
    fireEvent.click(within(gaveta).getByText("Entrar mesmo assim"));
    fireEvent.change(within(gaveta).getByPlaceholderText(/vacina marcada/), { target: { value: "Mostrou o agendamento" } });
    fireEvent.click(within(gaveta).getByRole("button", { name: "Registrar entrada com aviso" }));
    await waitFor(() => expect(api.entry).toHaveBeenCalledTimes(1));
  });

  it("PET-181 · 02c: sem reserva, aviso e botão 'Registrar entrada sem reserva' que registra", async () => {
    api.entryPrep.mockResolvedValue(prep({ reserved: false, vaccine: vac }));
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar entrada" }));
    const gaveta = await screen.findByRole("dialog", { name: "Registrar entrada" });
    await within(gaveta).findByText("Kiko não tem reserva hoje");
    fireEvent.click(within(gaveta).getByRole("button", { name: "Registrar entrada sem reserva" }));
    await waitFor(() => expect(api.entry).toHaveBeenCalledTimes(1));
  });

  it("PET-181 · 02d: sem saldo, 'Renovar pacote agora' leva a Pacotes e não trava a entrada", async () => {
    api.entryPrep.mockResolvedValue(prep({ vaccine: vac, noBalance: true }));
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar entrada" }));
    const gaveta = await screen.findByRole("dialog", { name: "Registrar entrada" });
    const aviso = await within(gaveta).findByTestId("aviso-02d");
    expect(within(aviso).getByText("Pacote sem saldo")).toBeTruthy();
    expect(within(aviso).getByRole("link", { name: "Renovar pacote agora" }).getAttribute("href")).toMatch(/^\/app\/pacotes\/?\?pet=p1$/);
    fireEvent.click(within(gaveta).getByRole("button", { name: /Confirmar entrada/ }));
    await waitFor(() => expect(api.entry).toHaveBeenCalledTimes(1));
  });

  it("PET-181 · sem o dado do pacote (PET-44) o 02d não aparece", async () => {
    api.entryPrep.mockResolvedValue(prep({ vaccine: vac }));
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar entrada" }));
    const gaveta = await screen.findByRole("dialog", { name: "Registrar entrada" });
    await within(gaveta).findByRole("button", { name: /Confirmar entrada/ });
    expect(within(gaveta).queryByTestId("aviso-02d")).toBeNull();
  });

  it("PET-181 · os 3 avisos juntos aparecem e uma só confirmação registra a entrada", async () => {
    api.entryPrep.mockResolvedValue(prep({ reserved: false, noBalance: true }));
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar entrada" }));
    const gaveta = await screen.findByRole("dialog", { name: "Registrar entrada" });
    await within(gaveta).findByText("Antirrábica vencida desde 01/11 (há 20 dias)");
    expect(within(gaveta).getByText("Kiko não tem reserva hoje")).toBeTruthy();
    expect(within(gaveta).getByTestId("aviso-02d")).toBeTruthy();
    fireEvent.click(within(gaveta).getByText("Entrar mesmo assim"));
    fireEvent.change(within(gaveta).getByPlaceholderText(/vacina marcada/), { target: { value: "Carteira nova em casa" } });
    fireEvent.click(within(gaveta).getByRole("button", { name: "Registrar entrada com aviso" }));
    await waitFor(() => expect(api.entry).toHaveBeenCalledTimes(1));
  });

  it("PET-181: a lista do dia mostra as marcas 'Sem reserva' e 'Sem saldo' da entrada", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      present: [pet({ appointmentId: "a9", petId: "p9", petName: "Pipoca", arrivedAt: "08:10", noReservation: true, noBalance: true })],
      inside: 1,
      slots: { used: 1, limit: 9 },
    });
    render(<HojeCreche />);
    await screen.findByText("Pipoca");
    expect(await screen.findByText("Sem reserva · Sem saldo")).toBeTruthy();
  });

  it("01d: busca sem resultado mostra o termo e o botão Cadastrar pet novo para /app/clientes/?novo=1", async () => {
    render(<HojeCreche />);
    await screen.findByTestId("estado-vazio-01b");
    fireEvent.change(screen.getByLabelText("Buscar pet ou tutor"), { target: { value: "Zzz" } });
    const link = await screen.findByRole("link", { name: "Cadastrar pet novo" });
    // O Next normaliza a barra final do href; o que importa é a rota e o ?novo=1.
    expect(link.getAttribute("href")).toMatch(/^\/app\/clientes\/?\?novo=1$/);
    expect(screen.getByText(/Nenhum pet encontrado para “Zzz”\./)).toBeTruthy();
  });

  it("01d: falha na busca não vira 'sem resultado' (sem hits, sem botão)", async () => {
    api.busca.mockRejectedValue(new Error("api caiu"));
    render(<HojeCreche />);
    await screen.findByTestId("estado-vazio-01b");
    fireEvent.change(screen.getByLabelText("Buscar pet ou tutor"), { target: { value: "Zzz" } });
    await waitFor(() => expect(api.busca).toHaveBeenCalledWith("Zzz"));
    expect(screen.queryByText(/Nenhum pet encontrado/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Cadastrar pet novo" })).toBeNull();
  });

  it("a busca no celular tem o texto Buscar, não só a lupa", async () => {
    render(<HojeCreche />);
    await screen.findByTestId("estado-vazio-01b");
    const abrir = screen.getByRole("button", { name: "Abrir a busca" });
    expect(abrir.textContent).toContain("Buscar");
  });

  it("Na porta agora com mais de 4 indica que há mais pets rolando a página", async () => {
    // "Agora" do teste é 07:00 no fuso da loja: só entra na porta quem chega até 07:15.
    const muitos = Array.from({ length: 6 }, (_, i) =>
      pet({ appointmentId: `m${i}`, petId: `mp${i}`, petName: `Pet${i}`, time: `07:${String(i * 3).padStart(2, "0")}`, termSignedOn: "2026-12-02" }),
    );
    api.hoje.mockResolvedValue({ ...data, arrivals: muitos, present: [], ready: [] });
    render(<HojeCreche />);
    expect(await screen.findByText(/Role a página para ver os outros 2 pets/)).toBeTruthy();
  });

  it("o painel de detalhe rola por dentro e o chip de horário não corta o texto", () => {
    const hoje156 = readFileSync(join(process.cwd(), "src/styles/hoje-156.css"), "utf8");
    expect(hoje156).toMatch(/\.quadro-ficha-fixa \{ max-height: calc\(100dvh - 24px\); overflow-y: auto; \}/);
    // Sem botão flutuante: os atalhos do diário e da rota ficam na própria barra, em fluxo.
    expect(hoje156).not.toMatch(/\.quadro-pagina \{ padding-bottom: 160px; \}/);
    expect(hoje156).toMatch(/\.quadro-pagina \.quadro-topo \.quadro-diarios \{\s*grid-area: diario;/);
    const card = readFileSync(join(process.cwd(), "src/styles/card-servico.css"), "utf8");
    expect(card).toMatch(/\.cs-extra span \{[^}]*white-space: normal;/);
    const celular = readFileSync(join(process.cwd(), "src/styles/celular.css"), "utf8");
    expect(celular).toMatch(/\.quadro-abas::after/);
    expect(celular).toMatch(/\.cr-chips \{\s*box-shadow: inset -18px 0 12px/);
  });
  it("o estado vazio usa só os tokens do tema, sem cor fixa", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
    const bloco = css.slice(css.indexOf(".quadro-vazio-01b {"));
    expect(bloco).toContain("var(--brand)");
    expect(bloco.slice(0, bloco.indexOf("}"))).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

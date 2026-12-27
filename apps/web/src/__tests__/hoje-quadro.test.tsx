import { readFileSync } from "node:fs";
import { join } from "node:path";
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

// O jsdom ainda não tem <dialog>.showModal().
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { HojeCreche } from "@/components/creche/Hoje";

const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: "2027-03-10", days: 80 } as const;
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
    pet({ appointmentId: "a1", petId: "p1", petName: "Kiko", time: "23:55", species: "gato" }),
    pet({ appointmentId: "a2", petId: "p2", petName: "Fred", time: "09:00", vaccine: expired }),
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
  vaccinesToRenew: {
    total: 2,
    names: ["Fred", "Bob"],
    items: [
      { petId: "p2", name: "Fred", tutorName: "Davi Prado", species: "cao", breed: "SRD", state: "vencida", vaccine: "Antirrábica", dueDay: "2026-11-01", days: -20, text: "Antirrábica venceu em 01/11" },
      { petId: "p9", name: "Bob", tutorName: "Eva Souza", species: "gato", breed: "SRD", state: "vence_em_breve", vaccine: "V10", dueDay: "2027-01-10", days: 15, text: "V10 vence em 10/01" },
    ],
  },
  isToday: true,
  van: { pets: 2, seats: 6, names: ["Kiko", "Pipoca"] },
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

/** A hora é a da loja (America/Sao_Paulo), não a do aparelho: 15:40 UTC = 12:40. */
const hora = "12:40";
const coluna = (nome: string) => screen.getByRole("region", { name: new RegExp(`^${nome}`) });

describe("Hoje · quadro do dia (desenho 01 · Painel do dia)", () => {
  it("mostra as colunas do desenho, a ficha, próximos dias e vacinas para renovar", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    for (const t of ["A caminho", "Na casa", "Pronto para sair", "Já foi", "Na porta agora"]) expect(coluna(t)).toBeTruthy();
    // sem seleção não há ficha solta na tela: ela só abre ao tocar numa etiqueta
    expect(screen.queryByText("Ficha do pet")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Ficha de Pipoca" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Quinta, 24 de dezembro" })).toBeTruthy();
    expect(screen.getByText(/^Às \d+h\d\d, 1 na casa\. Ainda cabem 6 na creche e 4 no hotel\.$/)).toBeTruthy();
    expect(screen.getByText("Próximos dias")).toBeTruthy();
    expect(screen.getAllByText("Fechada").length).toBeGreaterThan(0);
    expect(screen.getByText("Vacinas para renovar")).toBeTruthy();
    expect(screen.getByText("1 vencida e 1 perto de vencer")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Avisar os 2 tutores" }).getAttribute("href")).toBe("/app/vacinas");
    expect(screen.getAllByRole("link", { name: /Fred/ }).some((l) => l.getAttribute("href") === "/app/clientes/ficha?id=p2")).toBe(true);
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
    expect(within(coluna("A caminho")).getByText("falta termo")).toBeTruthy();
    expect(within(coluna("A caminho")).queryByText("Fred")).toBeNull();
    expect(within(coluna("Já foi")).getByText("Creche, 11:50")).toBeTruthy();
  });

  it("a ficha mostra vacinas, termo, pertences e alergia do que já existe", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Pipoca/ }));
    const ficha = screen.getByRole("complementary", { name: "Ficha de Pipoca" });
    expect(within(ficha).getAllByText("Vacinas em dia").length).toBeGreaterThan(0);
    expect(within(ficha).getAllByText("Termo assinado").length).toBeGreaterThan(0);
    expect(within(ficha).getByText("em 02/12")).toBeTruthy();
    expect(within(ficha).getByText("2 guias e ração")).toBeTruthy();
    expect(within(ficha).getByText("Alergia: frango")).toBeTruthy();
  });

  it("PET-146: a ficha abre em folha, com a faixa do serviço no topo e o nome no corpo", async () => {
    const { container } = render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Pipoca/ }));
    const folha = document.querySelector("dialog.folha")!;
    expect(folha).toBeTruthy();
    const cabeca = folha.querySelector(".folha-cabeca")!;
    expect(cabeca.getAttribute("data-servico")).toBe("creche");
    expect(cabeca.textContent).toContain("Creche");
    const ficha = within(folha as HTMLElement).getByRole("complementary", { name: "Ficha de Pipoca" });
    expect(ficha.querySelector(".ficha-pet")).toBeTruthy();
    expect(ficha.querySelector(".pet-portrait")).toBeTruthy();
    expect(container).toBeTruthy();
  });

  it("na casa: marcar pronto chama a API e desfazer entrada fica à mão", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Pipoca/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pronta para sair" }));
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
    const ficha = screen.getByRole("complementary", { name: "Ficha de Kiko" });
    const folha = screen.getByRole("dialog", { name: "Ficha do pet" });
    expect(folha.querySelector(".folha-rodape")).toBeTruthy();
    expect(within(folha as HTMLElement).getByRole("button", { name: "Dar entrada" })).toBeTruthy();
    expect(within(ficha).queryByRole("button", { name: "Registrar termo" })).toBeNull();
    // Um aviso só: "Termo sem assinatura" com o link; o campo da data só abre ao clicar.
    expect(within(ficha).getByText("Termo sem assinatura")).toBeTruthy();
    expect(within(ficha).queryByLabelText("Termo assinado em")).toBeNull();
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar data" }));
    fireEvent.change(within(ficha).getByLabelText("Termo assinado em"), { target: { value: "2026-12-02" } });
    api.setTerm.mockResolvedValue({ petId: "p1" });
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar termo" }));
    await waitFor(() => expect(api.setTerm).toHaveBeenCalledWith("p1", "2026-12-02"));
  });

  it("o rodapé da folha tem Dar entrada e a ficha tem a lista de saúde e termo; saída sem hora não fica pela metade", async () => {
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Kiko/ }));
    const ficha = screen.getByRole("complementary", { name: "Ficha de Kiko" });
    const folha = screen.getByRole("dialog", { name: "Ficha do pet" });
    expect(within(folha as HTMLElement).getByRole("button", { name: "Dar entrada" })).toBeTruthy();
    expect(ficha.querySelector(".ficha-lista")).toBeTruthy();
    expect(screen.queryByText(/saiu às$/)).toBeNull();
  });

  it("quem está chegando ganha a coluna Na porta agora com o cartão e a ação principal", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    api.entryPrep.mockReturnValue(new Promise(() => {}));
    const porta = coluna("Na porta agora");
    expect(within(porta).getByRole("heading", { level: 2 }).textContent).toContain("1");
    fireEvent.click(within(porta).getByRole("button", { name: "Dar entrada · Fred" }));
    await waitFor(() => expect(api.entryPrep).toHaveBeenCalledWith("p2", "a2"));
  });

  it("o texto do topo soma o mesmo que as colunas e na casa não conta quem está pronto", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const n = (nome: string) => Number(within(coluna(nome)).getAllByText(/^\d+$/)[0]!.textContent);
    expect(n("A caminho")).toBe(1);
    expect(n("Na porta agora")).toBe(1);
    expect(n("Na casa")).toBe(1);
    expect(n("Pronto para sair")).toBe(1);
    // "inside" do servidor (4) soma quem está pronto; o texto segue a coluna.
    api.hoje.mockResolvedValue({ ...data, inside: 4, expected: 2 });
    cleanup();
    render(<HojeCreche />);
    expect(await screen.findByText(/^Às \d+h\d\d, 1 na casa\. Ainda cabem/)).toBeTruthy();
  });

  it("PET-134: o card tem o retrato do pet, a faixa do serviço e o trilho da coluna", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const casa = within(coluna("Na casa"));
    const card = casa.getByRole("button", { name: /^Pipoca/ }).closest(".cs")!;
    expect(card.querySelector(".pet-portrait")).toBeTruthy();
    expect(card.querySelector(".cs-faixa .cs-servico")?.textContent).toMatch(/Creche|Hotel|Banho/);
    expect(coluna("A caminho").querySelector(".guide-rail")).toBeTruthy();
  });

  it("PET-127: coluna com pets ganha largura mínima de 232 px e a vazia vira faixa estreita", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const cols = (screen.getByTestId("quadro").style.getPropertyValue("--colunas") || "").split(" minmax(").length;
    expect(cols).toBe(5);
    const valor = screen.getByTestId("quadro").getAttribute("style") ?? "";
    // PET-156: coluna com pets 170 px (cabem as 5 + a ficha em 1280); a vazia vira faixa de 112 px.
    expect(valor).toContain("minmax(170px, 1fr)");
  });

  it("PET-127: o retrato fica na linha do nome e o motivo vem depois, na linha de baixo", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const card = within(coluna("Na casa")).getByRole("button", { name: /^Pipoca/ }).closest(".cs")!;
    const corpo = card.querySelector(".cs-corpo")!;
    expect(corpo.querySelector(".cs-texto .cs-nome")).toBeTruthy();
    expect(corpo.querySelector(".cs-texto .cs-situacao")).toBeTruthy();
    expect(corpo.querySelector(".cs-retrato")).toBeTruthy();
  });

  it("a ficha não repete o nome da vacina", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    fireEvent.click(screen.getByRole("button", { name: /^Fred/ }));
    const ficha = screen.getByRole("complementary", { name: "Ficha de Fred" });
    expect(within(ficha).getAllByText("Antirrábica vencida").length).toBeGreaterThan(0);
    expect(within(ficha).queryByText("Antirrábica")).toBeNull();
  });

  it("a van do dia mostra só o que o sistema sabe e some sem transporte", async () => {
    const { unmount } = render(<HojeCreche />);
    const van = await screen.findByRole("region", { name: "Van do dia" });
    expect(within(van).getByText("2 pets de 6 lugares")).toBeTruthy();
    expect(within(van).getByText("Kiko, Pipoca")).toBeTruthy();
    unmount();
    api.hoje.mockResolvedValue({ ...data, van: null });
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(screen.queryByText("Van do dia")).toBeNull();
  });

  it("as setas trocam de dia, pedem o dia ao servidor e o dia de outra data não tem porta", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    api.hoje.mockResolvedValue({ ...data, today: "2026-12-25", isToday: false, arrivals: [data.arrivals[0]!] });
    fireEvent.click(screen.getByRole("button", { name: "Próximo dia" }));
    await waitFor(() => expect(api.hoje).toHaveBeenLastCalledWith("2026-12-25"));
    expect(await screen.findByRole("heading", { level: 1, name: "Sexta, 25 de dezembro" })).toBeTruthy();
    expect(screen.getByText(/^1 esperados, 1 na casa, 1 já foram\./)).toBeTruthy();
    expect(within(coluna("Na porta agora")).getByText("Ninguém chegando agora.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar para hoje" }));
    await waitFor(() => expect(api.hoje).toHaveBeenLastCalledWith(undefined));
  });

  it("a hora da porta usa o fuso da loja: 12h30 de Brasília já está na porta às 12h40, em qualquer aparelho", async () => {
    const lia = pet({ appointmentId: "a9", petId: "p9", petName: "Lia", time: "12:30", termSignedOn: "2026-12-02" });
    api.hoje.mockResolvedValue({ ...data, arrivals: [lia, data.arrivals[0]!], present: [] });
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(within(coluna("Na porta agora")).getByRole("button", { name: /^Lia/ })).toBeTruthy();
    expect(screen.getByText(/^Às 12h40, 0 na casa/)).toBeTruthy();
  });

  it("sem termo o card diz 'falta termo' em atenção; com termo e vacina em dia, não", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const kiko = within(coluna("A caminho")).getByRole("button", { name: /^Kiko/ }).closest(".cs")!;
    expect(kiko.querySelector(".cs-aviso.atencao")).toBeTruthy();
    const pipoca = within(coluna("Na casa")).getByRole("button", { name: /^Pipoca/ }).closest(".cs")!;
    expect(pipoca.querySelector(".cs-aviso")).toBeNull();
    expect(coluna("Na casa").classList.contains("col-casa")).toBe(true);
  });

  it("em outro dia o quadro só mostra: sem entrada, pronto, saída nem desfazer", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(screen.getByRole("button", { name: "Dar entrada · Kiko" })).toBeTruthy();
    api.hoje.mockResolvedValue({ ...data, today: "2026-12-25", isToday: false });
    fireEvent.click(screen.getByRole("button", { name: "Próximo dia" }));
    await screen.findByRole("heading", { level: 1, name: "Sexta, 25 de dezembro" });
    for (const nome of [/^Dar entrada/, /^Pronta para sair/, /^Dar saída/]) {
      expect(screen.queryAllByRole("button", { name: nome })).toHaveLength(0);
    }
    fireEvent.click(screen.getByRole("button", { name: /^Pipoca/ }));
    const ficha = screen.getByRole("complementary", { name: "Ficha de Pipoca" });
    expect(within(ficha).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Registrar termo" })).toBeNull();
  });

  it("a ficha abre em painel ao tocar na etiqueta e fecha sem deixar nada na coluna da porta", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(within(coluna("Na porta agora")).queryByText("Ficha do pet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Pipoca/ }));
    const painel = screen.getByRole("dialog", { name: "Ficha do pet" });
    expect(within(painel).getByRole("complementary", { name: "Ficha de Pipoca" })).toBeTruthy();
    expect(coluna("Na porta agora").contains(painel)).toBe(false);
    fireEvent.click(within(painel).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("complementary", { name: "Ficha de Pipoca" })).toBeNull();
  });

  it("a ação fica dentro do card do serviço, e todas as colunas usam o mesmo card", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const kiko = within(coluna("A caminho")).getByRole("button", { name: /^Kiko/ }).closest("li")!;
    expect(kiko.classList.contains("quadro-card")).toBe(true);
    expect(within(kiko).getByRole("button", { name: "Dar entrada · Kiko" })).toBeTruthy();
    const pipoca = within(coluna("Na casa")).getByRole("button", { name: /^Pipoca/ }).closest("li")!;
    expect(within(pipoca).getByRole("button", { name: "Marcar pronto · Pipoca" })).toBeTruthy();
    // mesma estrutura nas duas colunas: o botão principal está dentro do corpo do card
    for (const li of [kiko, pipoca]) {
      expect(li.querySelectorAll(".cs")).toHaveLength(1);
      expect(li.querySelector(".cs .cs-corpo .cs-acao .btn")).toBeTruthy();
    }
    expect(document.querySelector(".col-casa .quadro-grupo > ul")?.className).toBe("");
  });

  it("vacina vencida é selo de perigo e falta termo é selo de atenção, cada um com o motivo escrito", async () => {
    api.hoje.mockResolvedValue({
      ...data,
      present: [
        pet({ appointmentId: "m1", petId: "m1", petName: "Mimi", arrivedAt: "08:00", vaccine: expired, termSignedOn: "2026-12-02" }),
        pet({ appointmentId: "m2", petId: "m2", petName: "Nina", arrivedAt: "08:00", termSignedOn: null }),
      ],
    });
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const casa = within(coluna("Na casa"));
    const mimi = casa.getByRole("button", { name: /^Mimi/ }).closest(".cs")!;
    expect(mimi.querySelector(".cs-aviso.erro")).toBeTruthy();
    expect(within(mimi as HTMLElement).getByText("Vacina vencida")).toBeTruthy();
    const nina = casa.getByRole("button", { name: /^Nina/ }).closest(".cs")!;
    expect(nina.querySelector(".cs-aviso.atencao")).toBeTruthy();
    expect(within(nina as HTMLElement).getByText("falta termo")).toBeTruthy();
  });

  it("no celular as colunas viram abas com a contagem, começando pela porta quando há alguém nela", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const abas = screen.getByRole("tablist", { name: "Colunas do quadro" });
    const nomes = within(abas)
      .getAllByRole("tab")
      .map((t) => t.textContent);
    expect(nomes).toEqual(["A caminho · 1", "Na porta · 1", "Na casa · 1", "Pronto para sair · 1", "Já foi · 1"]);
    expect(within(abas).getByRole("tab", { name: "Na porta · 1" }).getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector(".quadro-lado")!.classList.contains("is-active")).toBe(true);
    fireEvent.click(within(abas).getByRole("tab", { name: "Na casa · 1" }));
    expect(coluna("Na casa").classList.contains("is-active")).toBe(true);
    expect(document.querySelector(".quadro-lado")!.classList.contains("is-active")).toBe(false);
  });

  it("sem ninguém na porta a aba inicial é A caminho", async () => {
    api.hoje.mockResolvedValue({ ...data, arrivals: [data.arrivals[0]!] });
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(screen.getByRole("tab", { name: "A caminho · 1" }).getAttribute("aria-selected")).toBe("true");
  });

  it("sem ninguém na porta nem a caminho a aba inicial é Na casa, e as abas não têm esmaecido por cima", async () => {
    api.hoje.mockResolvedValue({ ...data, arrivals: [] });
    render(<HojeCreche />);
    await screen.findAllByText("Pipoca");
    expect(screen.getByRole("tab", { name: "Na casa · 1" }).getAttribute("aria-selected")).toBe("true");
    const css = readFileSync(join(process.cwd(), "src/styles/creche.css"), "utf8");
    const bloco = css.slice(css.indexOf("Hoje no celular: Quadro e Planta"));
    expect(bloco.slice(0, bloco.indexOf(".quadro-aba {"))).not.toMatch(/mask-image/);
  });

  it("as setas de dia ficam no cabeçalho junto da data, com a busca e o diário no mesmo bloco", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const topo = document.querySelector(".quadro-topo")!;
    expect(topo.querySelector(".quadro-seta-ant")).toBeTruthy();
    expect(topo.querySelector(".quadro-seta-prox")).toBeTruthy();
    expect(topo.querySelector(".quadro-titulo h1")).toBeTruthy();
    expect(topo.querySelector(".cr-search")).toBeTruthy();
    expect(topo.querySelector(".quadro-diario")).toBeTruthy();
  });

  it("PET-147: o cartão do dia abre a agenda do dia e a etiqueta de vacina mostra o prazo", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const dia = screen.getAllByRole("link", { name: /Abrir a agenda de/ })[0]!;
    expect(dia.getAttribute("href")).toMatch(/^\/app\/agenda\?dia=2026-12-2[56]$/);
    expect(screen.getByText("Antirrábica venceu há 20 dias")).toBeTruthy();
    expect(screen.getByText("V10 vence em 15 dias")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Vencidas" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Vencem em até 30 dias" })).toBeTruthy();
  });

  it("PET-147 revisão: o corte de vacinas é por grupo, então as próximas não somem atrás das vencidas", async () => {
    const vencidas = Array.from({ length: 6 }, (_, i) => ({
      petId: `v${i}`,
      name: `Vencida ${i}`,
      tutorName: "Tutor",
      species: "cao" as const,
      breed: "SRD",
      state: "vencida" as const,
      vaccine: "V10",
      dueDay: "2026-11-01",
      days: -20 + i,
      text: "V10 venceu em 01/11",
    }));
    const proximas = [
      { petId: "n1", name: "Proxima Um", tutorName: "Tutor", species: "cao" as const, breed: "SRD", state: "vence_em_breve" as const, vaccine: "V10", dueDay: "2027-01-10", days: 15, text: "V10 vence em 10/01" },
      { petId: "n2", name: "Proxima Dois", tutorName: "Tutor", species: "cao" as const, breed: "SRD", state: "vence_em_breve" as const, vaccine: "V10", dueDay: "2027-01-12", days: 17, text: "V10 vence em 12/01" },
    ];
    api.hoje.mockResolvedValue({
      ...data,
      vaccinesToRenew: { total: 8, names: ["Vencida 0"], items: [...vencidas, ...proximas] },
    });
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    expect(screen.getByRole("heading", { name: "Vencem em até 30 dias" })).toBeTruthy();
    expect(screen.getByText("Proxima Um")).toBeTruthy();
    expect(screen.getByText("Proxima Dois")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver os outros 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver os outros 1" }));
    expect(screen.getByText("Vencida 5")).toBeTruthy();
  });

  it("PET-147 revisão: cartões de dia empilham as etiquetas e as colunas rolam por dentro", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    expect(css).toContain(".quadro-dias {");
    expect(css).toMatch(/\.quadro-dias \{[^}]*grid-template-columns: repeat\(4/);
    expect(css).toMatch(/\.quadro-dia-card \{[^}]*flex-direction: column/);
    expect(css).toMatch(/@media \(min-width: 1101px\)[\s\S]*?\.quadro-col, \.quadro-lado \{[^}]*overflow-y: auto/);
    const planta = readFileSync(join(process.cwd(), "src/styles/planta.css"), "utf8");
    expect(planta).toMatch(/\.quadro-pagina \.quadro-abas \{[^}]*flex-wrap: nowrap[^}]*overflow-x: auto/);
    expect(planta).toMatch(/\.quadro-pagina \.quadro-aba \{[^}]*flex: 0 0 auto/);
  });

  it("sem dado não inventa: sem limite de hotel o resumo só fala da creche", async () => {
    api.hoje.mockResolvedValue({ ...data, boardingSlots: { used: 0, limit: null } });
    render(<HojeCreche />);
    expect(await screen.findByText(/^Às \d+h\d\d, 1 na casa\. Ainda cabem 6 na creche\.$/)).toBeTruthy();
  });
});

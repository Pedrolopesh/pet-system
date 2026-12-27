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
  exitPrep: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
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
  label: "Vacina vencida",
  vaccine: "V10",
  dueDay: "2026-01-01",
  days: -300,
} as const;

const pet: HojePet = {
  appointmentId: "a1",
  petId: "p1",
  petName: "Fred",
  breed: "SRD",
  ageText: "2 anos",
  tutorName: "Ana",
  // Hora combinada bem depois do "agora" do teste: fica em A caminho, não em "Na porta agora".
  time: "23:55",
  vaccine: expired,
  balance: "Avulsa",
  line: "creche",
  arrivedAt: null,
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
};

const data: Hoje = {
  turmas: { day: "2026-12-24", daycare: { used: 1, limit: 9 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 5, pets: [] } },
  today: "2026-12-24",
  now: "2026-12-24T15:40:00.000Z",
  inside: 0,
  firstArrival: null,
  lastArrival: null,
  expected: 1,
  nextExpected: null,
  slots: { used: 0, limit: 9 },
  boardingSlots: { used: 0, limit: 5 },
  vaccineProblems: { total: 1, expired: 1, soon: 0 },
  alert: null,
  arrivals: [pet],
  present: [],
  ready: [],
  departed: [],
  left: 0,
  nextDays: [
    { day: "2026-12-26", daycare: { used: 5, limit: 9 }, boarding: { used: 2, limit: 5 }, closed: false, baths: 4 },
    { day: "2026-12-27", daycare: { used: 1, limit: 9 }, boarding: { used: 1, limit: 5 }, closed: false, baths: 0 },
  ],
  vaccinesToRenew: { total: 1, names: ["Fred"] },
};

const prep = (block: boolean): EntryPrep => ({
  petId: "p1",
  appointmentId: "a1",
  pet: { name: "Fred", breed: "SRD", line: "creche", tutorName: "Ana", tutorPhone: "" },
  vaccine: expired,
  reserved: true,
  slots: { used: 0, limit: 9 },
  balance: null,
  bringers: [{ kind: "tutor", name: "Ana", label: "Tutor" }],
  suggestedTime: "09:00",
  blockExpiredVaccine: block,
});

beforeEach(() => {
  api.hoje.mockResolvedValue(data);
  api.entry.mockResolvedValue({ appointmentId: "a1", balanceBefore: null, balanceAfter: null, received: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Hoje · correções da revisão", () => {
  it("o trilho da guia fica logo abaixo do título de cada coluna, e não depois do quadro", async () => {
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Fred");
    const cols = container.querySelectorAll(".quadro-col");
    expect(cols).toHaveLength(5); // A caminho, Na casa, Pronto para sair, Já foi e Na porta agora
    for (const c of cols) {
      expect(c.children[0]?.tagName).toBe("H2");
      expect(c.children[1]?.classList.contains("guide-rail")).toBe(true);
    }
    expect(container.querySelector(".quadro + .guide-rail")).toBeNull();
  });

  it("banho avulso aparece no grupo 'Banho' de A caminho e de Pronto para sair", async () => {
    const luna = { ...pet, appointmentId: "b1", petId: "p2", petName: "Luna", line: "banho", vaccine: vac } as HojePet;
    const lola = { ...luna, appointmentId: "b2", petId: "p3", petName: "Lola", readyAt: "13:10" } as HojePet;
    api.hoje.mockResolvedValue({ ...data, arrivals: [luna], ready: [lola] });
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Luna");
    expect(screen.getByText("Lola")).toBeTruthy();
    // Um pet só por grupo: o porte vira texto no cartão (PET-139), sem placa.
    const portes = [...container.querySelectorAll(".quadro-porte")].map((e) => e.textContent);
    // PET-156: o serviço aparece só na faixa do cartão, sem rótulo de grupo "Banho".
    expect(portes.filter((t) => t === "Banho")).toHaveLength(0);
  });

  it("banho do mesmo dia vira informação da etiqueta e 'Dar entrada' leva o atendimento tocado", async () => {
    const paco = { ...pet, appointmentId: "c1", petName: "Paçoca", vaccine: vac, bath: "14:30" } as HojePet;
    api.hoje.mockResolvedValue({ ...data, arrivals: [paco] });
    api.entryPrep.mockResolvedValue(prep(false));
    render(<HojeCreche />);
    expect(await screen.findByText("Banho 14h30")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Paçoca/ }));
    fireEvent.click(screen.getByRole("button", { name: "Dar entrada" }));
    await waitFor(() => expect(api.entryPrep).toHaveBeenCalledWith("p1", "c1"));
  });

  it("servidor sem os blocos novos: vacinas vêm das etiquetas e 'Próximos dias' não aparece vazio", async () => {
    const { nextDays: _n, vaccinesToRenew: _v, ...old } = data;
    void _n;
    void _v;
    api.hoje.mockResolvedValue(old);
    render(<HojeCreche />);
    await screen.findAllByText("Fred");
    expect(screen.queryByText("Próximos dias")).toBeNull();
    expect(screen.queryByText("Nenhuma vacina vencida ou perto de vencer.")).toBeNull();
    expect(screen.getByText(/V10 venceu há/)).toBeTruthy();
  });

  it("ação do passo direto na etiqueta, ficha ao tocar e resumo com 24 h", async () => {
    api.entryPrep.mockResolvedValue(prep(false));
    render(<HojeCreche />);
    fireEvent.click((await screen.findAllByRole("button", { name: /^Fred/ }))[0]!);
    expect(screen.getByLabelText("Ficha de Fred")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).parentElement?.textContent).toMatch(
      /0 na casa/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Dar entrada · Fred" }));
    await waitFor(() => expect(api.entryPrep).toHaveBeenCalledWith("p1", "a1"));
  });

  it("falha ao carregar mostra o cartão de erro com 'Tentar de novo', e a tela segue de pé", async () => {
    api.hoje.mockRejectedValueOnce(new Error("falhou"));
    render(<HojeCreche />);
    expect(await screen.findByText("Não deu para carregar o quadro do dia")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Hoje" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findAllByText("Fred")).toBeTruthy();
    expect(screen.queryByText("Não deu para carregar o quadro do dia")).toBeNull();
  });

  it("resposta incompleta do servidor não derruba a página: vira quadro vazio", async () => {
    api.hoje.mockResolvedValue({ today: "2026-12-24", now: "2026-12-24T15:40:00.000Z" });
    render(<HojeCreche />);
    expect(await screen.findByText("Ninguém a caminho.")).toBeTruthy();
    expect(screen.getByText("Ninguém na casa agora.")).toBeTruthy();
    expect(screen.getByText("Ninguém saiu ainda.")).toBeTruthy();
  });

  it("próximos dias mostra a linha de banho com a contagem real", async () => {
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Fred");
    const chips = [...container.querySelectorAll(".quadro-dia-chip.svc-banho")];
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.some((c) => c.textContent?.includes("4"))).toBe(true);
    expect(chips.some((c) => c.textContent?.includes("0"))).toBe(true);
  });

  it("vacina vencida: nenhuma opção vem marcada e conferida também pede o motivo", async () => {
    api.entryPrep.mockResolvedValue(prep(false));
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Fred/ }));
    fireEvent.click(screen.getByRole("button", { name: "Dar entrada" }));
    const radios = await screen.findAllByRole("radio", {
      name: /Carteira conferida|Entrar mesmo assim|Não receber hoje/,
    });
    expect(radios.every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    const confirmar = () =>
      screen.getByRole("button", { name: /Registrar entrada com aviso|Confirmar entrada/ }) as HTMLButtonElement;
    // O botão responde sempre: sem escolha, mostra o que falta junto do campo e não envia (PET-139).
    expect(confirmar().disabled).toBe(false);
    fireEvent.click(confirmar());
    expect((await screen.findAllByText(/Escolha o que aconteceu com a vacina vencida/)).length).toBeGreaterThan(0);
    expect(api.entry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: /Carteira conferida/ }));
    fireEvent.click(confirmar());
    expect((await screen.findAllByText(/Escreva o motivo da entrada/)).length).toBeGreaterThan(0);
    expect(api.entry).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: "Mostrou a carteira" } });
    expect(confirmar().disabled).toBe(false);
    fireEvent.click(confirmar());
    await waitFor(() =>
      expect(api.entry).toHaveBeenCalledWith(
        expect.objectContaining({ vaccine: { action: "conferida", reason: "Mostrou a carteira" } }),
      ),
    );
  });

  it("com o bloqueio ligado só resta não receber hoje", async () => {
    api.entryPrep.mockResolvedValue(prep(true));
    render(<HojeCreche />);
    fireEvent.click(await screen.findByRole("button", { name: /^Fred/ }));
    fireEvent.click(screen.getByRole("button", { name: "Dar entrada" }));
    await screen.findAllByRole("radio");
    const radios = screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).name === "vac");
    const names = radios.map((r) => within(r.closest("label")!).getByText(/./, { selector: "strong" }).textContent);
    expect(names).toEqual(["Não receber hoje"]);
  });
});

describe("Design A · carregamento", () => {
  it("o bloco de carregamento usa tokens do design A, sem o lilás antigo", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/base.css"), "utf8");
    const bloco = css.slice(css.indexOf(".skeleton {"), css.indexOf("}", css.indexOf(".skeleton {")));
    expect(bloco).toContain("var(--line)");
    expect(bloco).toContain("var(--brand-mist)");
    expect(bloco).toContain("var(--radius");
    expect(bloco).not.toMatch(/#f1eaf4|#f8f3fa/i);
    for (const f of ["base.css", "app.css", "design.css", "components.css", "creche.css"]) {
      const text = readFileSync(join(process.cwd(), "src/styles", f), "utf8");
      expect(text, f).not.toMatch(/#f1eaf4|#f8f3fa/i);
    }
  });
});

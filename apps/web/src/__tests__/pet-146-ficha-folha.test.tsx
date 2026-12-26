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
    pet({ appointmentId: "a1", petId: "p1", petName: "Kiko", time: "23:55", species: "gato", vaccine: expired }),
    pet({ appointmentId: "a2", petId: "p2", petName: "Fred", time: "09:00", vaccine: expired }),
    pet({ appointmentId: "a6", petId: "p6", petName: "Lia", time: "23:55", termSignedOn: "2026-12-02" }),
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
    pet({ appointmentId: "a5", petId: "p5", petName: "Kiara", arrivedAt: "07:50", readyAt: "11:40", departedAt: "11:50" }),
  ],
  left: 1,
  nextDays: [],
  vaccinesToRenew: { total: 2, names: ["Fred", "Bob"] },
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

const abrir = async (nome: string) => {
  render(<HojeCreche />);
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${nome}`) }));
  return screen.getByRole("dialog", { name: "Ficha do pet" });
};

describe("PET-146: ficha do pet em folha", () => {
  it("a folha tem a forma da seção 3: fundo escuro, cantos de cima, puxador, cabeça de 68 e rodapé de 84", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/folha.css"), "utf8");
    expect(css).toMatch(/\.folha\[open\][^}]*bottom: 0;/);
    expect(css).toMatch(/\.folha-caixa \{[^}]*border-radius: 20px 20px 0 0;/);
    expect(css).toMatch(/\.folha::backdrop \{[^}]*rgba\(23, 49, 59, 0\.62\)/);
    expect(css).toMatch(/\.folha-puxador \{[^}]*width: 44px;[^}]*height: 5px;/);
    expect(css).toMatch(/\.folha-cabeca \{[^}]*height: 68px;/);
    expect(css).toMatch(/\.folha-rodape \{[^}]*min-height: 84px;/);
    expect(css).toMatch(/\.folha-rodape \.btn \{[^}]*min-height: 52px;/);
    expect(css).toMatch(/@media \(min-width: 768px\) \{[^}]*\.folha\[open\] \{[^}]*width: min\(480px, 100vw\);/s);
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
  });

  it("na porta com vacina vencida: avisos em ordem erro, atenção, sucesso e rodapé com Atualizar vacina e Dar entrada", async () => {
    const folha = await abrir("Kiko");
    const ficha = within(folha).getByRole("complementary", { name: "Ficha de Kiko" });
    const avisos = Array.from(ficha.querySelectorAll(".ficha-aviso")).map((a) => a.textContent?.trim());
    expect(avisos).toEqual(["Antirrábica vencida", "Falta o termo"]);
    expect(ficha.querySelector(".ficha-aviso.erro")).toBeTruthy();
    expect(ficha.querySelector(".ficha-aviso.atencao")).toBeTruthy();
    const rodape = folha.querySelector(".folha-rodape")!;
    expect(within(rodape as HTMLElement).getByRole("link", { name: "Atualizar vacina" }).getAttribute("href")).toBe(
      "/app/clientes/ficha?id=p1",
    );
    expect(within(rodape as HTMLElement).getByRole("button", { name: "Dar entrada" })).toBeTruthy();
    // atalhos: quatro, em linha igual
    const atalhos = Array.from(ficha.querySelectorAll(".ficha-atalho")).map((a) => a.textContent?.trim());
    expect(atalhos).toEqual(["Ligar", "Mensagem", "Diário", "Vacinas"]);
    expect(ficha.querySelector('.ficha-atalho[href^="tel:"]')).toBeTruthy();
    // ordem das seções: hoje, tutor, saúde e termo
    const secoes = Array.from(ficha.querySelectorAll(".ficha-secao h4")).map((h) => h.textContent);
    expect(secoes).toEqual(["Hoje", "Tutor", "Saúde e termo"]);
  });

  it("na casa: rodapé com Pronta para sair e Dar saída, e Pronta para sair chama a API", async () => {
    const folha = await abrir("Pipoca");
    const ficha = within(folha).getByRole("complementary", { name: "Ficha de Pipoca" });
    const avisos = Array.from(ficha.querySelectorAll(".ficha-aviso")).map((a) => a.textContent?.trim());
    expect(avisos).toEqual(["Alergia a frango", "Vacinas em dia", "Termo assinado"]);
    const rodape = folha.querySelector(".folha-rodape")!;
    expect(within(rodape as HTMLElement).getByRole("button", { name: "Pronta para sair" })).toBeTruthy();
    expect(within(rodape as HTMLElement).getByRole("button", { name: "Dar saída" })).toBeTruthy();
    fireEvent.click(within(rodape as HTMLElement).getByRole("button", { name: "Pronta para sair" }));
    await waitFor(() => expect(api.ready).toHaveBeenCalledWith("a3"));
  });

  it("pronto tem só Dar saída no rodapé e já foi não tem rodapé", async () => {
    const folha = await abrir("Jade");
    const rodape = folha.querySelector(".folha-rodape")!;
    expect(within(rodape as HTMLElement).getByRole("button", { name: "Dar saída" })).toBeTruthy();
    expect(within(rodape as HTMLElement).queryByRole("button", { name: "Pronta para sair" })).toBeNull();
    fireEvent.click(within(folha).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ficha do pet" })).toBeNull());
    cleanup();
    const folhaKiara = await abrir("Kiara");
    expect(folhaKiara.querySelector(".folha-rodape")).toBeNull();
    expect(within(folhaKiara).getByRole("button", { name: "Desfazer saída" })).toBeTruthy();
  });

  it("a caminho sem pendência tem só Dar entrada no rodapé", async () => {
    const folha = await abrir("Lia");
    const rodape = folha.querySelector(".folha-rodape")!;
    expect(within(rodape as HTMLElement).getByRole("button", { name: "Dar entrada" })).toBeTruthy();
    expect(within(rodape as HTMLElement).queryByRole("link", { name: "Atualizar vacina" })).toBeNull();
  });

  it("com algo digitado, fechar pergunta antes", async () => {
    const folha = await abrir("Kiko");
    const ficha = within(folha).getByRole("complementary", { name: "Ficha de Kiko" });
    fireEvent.click(within(ficha).getByRole("button", { name: "Registrar data" }));
    fireEvent.change(within(ficha).getByLabelText("Termo assinado em"), { target: { value: "2026-12-02" } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(within(folha).getByRole("button", { name: "Fechar" }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Ficha do pet" })).toBeTruthy();
    confirm.mockReturnValue(true);
    fireEvent.click(within(folha).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ficha do pet" })).toBeNull());
    confirm.mockRestore();
  });

  it("o Voltar do aparelho fecha a folha", async () => {
    await abrir("Kiko");
    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ficha do pet" })).toBeNull());
  });

  it("rolar mostra o nome na faixa e abrir de novo zera a rolada", async () => {
    const folha = await abrir("Kiko");
    const corpo = folha.querySelector(".folha-corpo") as HTMLElement;
    corpo.scrollTop = 50;
    fireEvent.scroll(corpo);
    expect(folha.querySelector(".folha-cabeca")!.classList.contains("rolada")).toBe(true);
    fireEvent.click(within(folha).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ficha do pet" })).toBeNull());
    cleanup();
    const folha2 = await abrir("Kiko");
    expect(folha2.querySelector(".folha-cabeca")!.classList.contains("rolada")).toBe(false);
  });

  it("Hoje mostra Pronto e Saída quando a API manda as horas", async () => {
    const folha = await abrir("Jade");
    const ficha = within(folha).getByRole("complementary", { name: "Ficha de Jade" });
    expect(within(ficha).getByText("Pronto")).toBeTruthy();
    expect(within(ficha).getByText("12:30")).toBeTruthy();
    fireEvent.click(within(folha).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ficha do pet" })).toBeNull());
    cleanup();
    const folhaKiara = await abrir("Kiara");
    const fichaKiara = within(folhaKiara).getByRole("complementary", { name: "Ficha de Kiara" });
    expect(within(fichaKiara).getByText("Saída")).toBeTruthy();
    expect(within(fichaKiara).getByText("11:50")).toBeTruthy();
  });

  it("a faixa diz A caminho para quem ainda não chegou e Mensagem aponta para o atendimento", async () => {
    const folha = await abrir("Kiko");
    expect(folha.querySelector(".folha-sub")!.textContent).toBe("A caminho, chega 23:55");
    const ficha = within(folha).getByRole("complementary", { name: "Ficha de Kiko" });
    expect(ficha.querySelector('.ficha-atalho[href="/app/atendimento/"]')?.textContent).toBe("Mensagem");
  });

  it("a porta mostra cartão compacto e a folha abre ao tocar, sem id duplicado", async () => {
    render(<HojeCreche />);
    await screen.findAllByText("Kiko");
    const porta = screen.getByRole("region", { name: /^Na porta agora/ });
    expect(within(porta).queryByRole("complementary", { name: "Ficha de Fred" })).toBeNull();
    fireEvent.click(within(porta).getByRole("button", { name: /^Fred/ }));
    const folha = screen.getByRole("dialog", { name: "Ficha do pet" });
    expect(within(folha).getByRole("complementary", { name: "Ficha de Fred" })).toBeTruthy();
    expect(document.querySelectorAll("#ficha-saude")).toHaveLength(1);
  });

  it("Esc fecha a folha", async () => {
    const folha = await abrir("Kiko");
    fireEvent.keyDown(folha, { key: "Escape" });
    fireEvent(folha, new Event("cancel", { bubbles: true }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ficha do pet" })).toBeNull());
  });
});

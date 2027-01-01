import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar (mesmo padrão de overlay.test).
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.open = false;
};

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina Costa", role: "dono" }, shop: { name: "CTD", opensAt: "08:00", closesAt: "19:00", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

// Um atendimento de 30 minutos (09:00–09:30) para medir a altura do cartão curto.
const appt = {
  id: "a1",
  startsAt: "2026-12-20T09:00:00.000Z",
  endsAt: "2026-12-20T09:30:00.000Z",
  status: "agendado",
  source: "presencial",
  pet: { name: "Bob" },
  client: { name: "Ana" },
  service: { name: "Banho" },
  employee: null,
};
vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => [appt]), create: vi.fn() },
  employeesApi: { list: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: {
    turmas: vi.fn(async () => ({
      day: "",
      daycare: { used: 0, limit: 25 },
      turmas: [],
      semTurma: [],
      hotel: { used: 0, limit: 6, pets: [] },
    })),
  },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PET-100 alvos de clique de 40 px", () => {
  it("a caixa de marcar do cartão de avisos tem área de toque de 40x40 sem mudar o desenho", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // padding fora da caixa desenhada: content-box faz o alvo medir 40x40 (20 + 10 + 10).
    expect(css).toMatch(/\.dash \.notes input \{[^}]*box-sizing: content-box;/);
    expect(css).toMatch(/\.dash \.notes input \{[^}]*padding: 10px;/);
    // a lixeira do cartão segue com área de 44 px.
    expect(css).toMatch(/\.dash \.icon-btn \{\s*min-width: 44px;\s*min-height: 44px;\s*\}/);
  });

  it("painel, equipe e listas: botões pequenos e ícones de ação medem 44 px", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.dash \.btn\.sm,[^{]*\.equipe \.chip,[^{]*\{\s*min-height: 44px;/);
    expect(css).toMatch(/\.equipe \.icon-btn,\s*\.stack-page \.icon-btn \{\s*min-width: 44px;\s*min-height: 44px;/);
  });

  it("as células da grade têm no mínimo 40 px e continuam clicáveis para agendar", () => {
    // Horário passado fica bloqueado (PET-244): o relógio fica de manhã cedo para as 10:00 estarem livres.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 28, 6, 0, 0));
    render(<AgendaBoard />);
    const slots = Array.from(document.querySelectorAll<HTMLButtonElement>("button.slot"));
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      expect(parseFloat(slot.style.height)).toBeGreaterThanOrEqual(40);
    }
    // clicar numa célula vazia abre o formulário de agendamento com aquele horário.
    const alvo = slots.find((s) => (s.getAttribute("aria-label") ?? "").includes("10:00"));
    expect(alvo).toBeTruthy();
    fireEvent.click(alvo!);
    const time = document.querySelector<HTMLInputElement>('input[type="time"]');
    expect(time).toBeTruthy();
    expect(time?.value).toBe("10:00");
  });

  it("o cartão de evento de 30 minutos nunca fica abaixo de 40 px", async () => {
    render(<AgendaBoard />);
    await waitFor(() => expect(document.querySelectorAll("button.appt").length).toBeGreaterThan(0));
    const cards = Array.from(document.querySelectorAll<HTMLElement>("button.appt"));
    for (const card of cards) {
      expect(parseFloat(card.style.height)).toBeGreaterThanOrEqual(40);
    }
    // no desktop (2 px por minuto) o evento de 30 minutos continua com 60 px de duração na grade.
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.appt \{[^}]*min-height: 44px;/);
  });
});
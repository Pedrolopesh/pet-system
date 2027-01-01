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

const state = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => state.list), create: vi.fn() },
  employeesApi: { list: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: { turmas: vi.fn(async () => null) },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

// Segunda-feira 2030-01-07, 07h: nenhum horário do dia já passou.
const HOJE = new Date(2030, 0, 7, 7, 0, 0);
const at = (dia: number, h: number, min = 0) => new Date(2030, 0, dia, h, min).toISOString();
const banho = {
  id: "b", status: "confirmado", price: 0, notes: "", client: { id: "c", name: "Ana", phone: "11988887777" }, saleId: null, source: "balcao",
  withTransport: false, transportPrice: null, overCapacity: false, overCapacityBy: null, overCapacityAt: null,
  employee: { id: "e1", name: "Lu" }, startsAt: at(7, 16), endsAt: at(7, 17, 15),
  pet: { id: "pb", name: "Pingo", species: "gato", breed: "SRD" },
  service: { id: "s3", name: "Banho", serviceLine: "banho", occupiesSlot: false, serviceKind: "banho" },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: HOJE });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const slots = (c: HTMLElement, col: number) =>
  Array.from(c.querySelectorAll(".week-grid .grid-body .col")[col]!.querySelectorAll<HTMLButtonElement>(".slot"));
const nomesDe = (c: HTMLElement, col: number) => slots(c, col).map((b) => b.getAttribute("aria-label") ?? "");

async function semana() {
  state.list = [banho] as unknown as Appointment[]; // segunda, 16:00 às 17:15
  const r = render(<AgendaBoard />);
  fireEvent.click(r.getByRole("button", { name: "Semana" }));
  await waitFor(() => expect(r.container.querySelector(".week-grid .wk-appt")).toBeTruthy());
  return r;
}

describe("PET-268 · horários da Semana sob cartões", () => {
  it("horário tocado, mesmo em parte, por atendimento do dia não tem botão", async () => {
    const { container } = await semana();
    const nomes = nomesDe(container, 0);
    for (const h of ["16:00", "16:30", "17:00"]) expect(nomes.some((n) => n.endsWith(`às ${h}`))).toBe(false);
    expect(nomes.some((n) => n.endsWith("às 15:30"))).toBe(true);
    expect(nomes.some((n) => n.endsWith("às 17:30"))).toBe(true);
  });

  it("os outros dias mantêm o horário livre", async () => {
    const { container } = await semana();
    expect(nomesDe(container, 1).some((n) => n.endsWith("às 16:00"))).toBe(true);
    expect(nomesDe(container, 1).length).toBeGreaterThan(nomesDe(container, 0).length);
  });

  it("nenhum botão passa da altura da própria linha", async () => {
    const { container } = await semana();
    const linha = parseFloat(container.querySelector(".week-grid")!.getAttribute("style")?.match(/--px:\s*([\d.]+)/)?.[1] ?? "0") * 30;
    expect(linha).toBeGreaterThan(0);
    for (const b of slots(container, 1)) expect(parseFloat(b.style.height)).toBeLessThanOrEqual(linha + 0.001);
  });

  it("a altura do botão da Semana é a da linha, sem piso fixo que a faça passar dela", () => {
    // No jsdom a linha cai no mínimo (40 px) e o piso antigo, Math.max(40, ...), dá o mesmo número:
    // só o código mostra a regra. O medir de ponta a ponta (layout.spec.ts) confere a posição real.
    const fonte = readFileSync(join(process.cwd(), "src/components/app/AgendaBoard.tsx"), "utf8");
    const semana = fonte.slice(fonte.indexOf("coberto(m)"));
    const botao = semana.slice(semana.indexOf('className="slot"'), semana.indexOf("aria-label"));
    expect(botao).toContain("height: ROW * px");
    expect(botao).not.toMatch(/Math\.max\(\s*40/);
  });

  it("clique em horário livre abre o formulário com o dia e a hora", async () => {
    const r = await semana();
    fireEvent.click(slots(r.container, 1).find((b) => (b.getAttribute("aria-label") ?? "").endsWith("às 16:00"))!);
    const doc = r.container.ownerDocument;
    await waitFor(() => expect(doc.querySelector("#appointment-form")).toBeTruthy());
    expect((doc.querySelector('input[type="date"]') as HTMLInputElement).value).toBe("2030-01-08");
    expect((doc.querySelector('input[type="time"]') as HTMLInputElement).value).toBe("16:00");
  });
});

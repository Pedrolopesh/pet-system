import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_ROOMS, type Hoje, type HojePet } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => true }) }));
const api = vi.hoisted(() => ({ hoje: vi.fn(), busca: vi.fn(), moveRoom: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

import { HojeCreche } from "@/components/creche/Hoje";

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");
const vac = { state: "em_dia", label: "Vacinas em dia", vaccine: null, dueDay: null, days: null } as const;
const pet = (id: string, name: string, extra: Partial<HojePet> = {}): HojePet => ({
  appointmentId: `a-${id}`, petId: `p-${id}`, petName: name, breed: "SRD", ageText: "2 anos", tutorName: "Ana", time: "08:00",
  vaccine: vac, balance: "Avulsa", line: "creche", arrivedAt: "08:10", readyAt: null, departedAt: null, tutorPhone: "", allergies: "",
  notes: "", belongings: "", termSignedOn: "2026-01-01", vaccineOverride: null, turma: "grandes", weightKg: 25, size: null, roomKey: null,
  ...extra,
});
const base: Hoje = {
  turmas: { day: "2026-12-24", daycare: { used: 2, limit: 12 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 6, pets: [] } },
  today: "2026-12-24", now: "2026-12-24T15:40:00.000Z", inside: 0, firstArrival: null, lastArrival: null, expected: 0, nextExpected: null,
  slots: { used: 2, limit: 12 }, boardingSlots: { used: 0, limit: 6 }, vaccineProblems: { total: 0, expired: 0, soon: 0 },
  alert: null, arrivals: [], present: [pet("1", "Simba"), pet("2", "Maya", { turma: "medios" })], ready: [], departed: [], left: 0,
  nextDays: [], vaccinesToRenew: { total: 0, names: [] }, planta: { rooms: DEFAULT_ROOMS, custom: false },
  van: { pets: 2, seats: 8, names: ["Nick", "Toddy"] },
};
afterEach(() => cleanup());

describe("PET-157 · Planta do dia (A2 04)", () => {
  it("título 'Cômodo aberto' fica antes da guia, na linha do título da planta, e a ficha mostra os cachorros do porte", async () => {
    api.hoje.mockResolvedValue(base);
    const { container } = render(<HojeCreche />);
    await screen.findAllByText("Simba");
    fireEvent.click(screen.getByRole("button", { name: /Planta/ }));
    const planta = await screen.findByTestId("planta");
    const filhos = Array.from(planta.children);
    const titulo = filhos.findIndex((e) => e.matches("h2.planta-ficha-t"));
    const guia = filhos.findIndex((e) => e.matches(".guide-rail"));
    expect(titulo).toBeGreaterThan(-1);
    expect(titulo).toBeLessThan(guia);
    const ficha = screen.getByRole("complementary", { name: /Cômodo aberto: Pátio/ });
    // Abaixo de 1101 px o título que vale é o de dentro da ficha; o do topo fica escondido por CSS.
    expect(ficha.querySelector("h2.planta-ficha-t-lado")?.textContent).toBe("Cômodo aberto");
    const c = css("planta-157.css");
    expect(c).toMatch(/\.planta-ficha-t-topo \{ display: none; \}/);
    expect(c).toMatch(/@media \(min-width: 1101px\) \{\s*\.planta-ficha-t-topo \{ display: block; \}\s*\.planta-ficha-t-lado \{ display: none; \}/);
    expect(ficha.querySelectorAll(".planta-papel-caes svg")).toHaveLength(2);
    expect(within(ficha).getByText("Cabem mais 10")).toBeTruthy();
    expect(container.querySelector(".planta-comodo.aberto > header.placa")?.textContent).toContain("2 de 12 lugares");
  });

  it("a van aparece desenhada ao lado do texto, com a contagem e os nomes", async () => {
    api.hoje.mockResolvedValue(base);
    render(<HojeCreche />);
    await screen.findAllByText("Simba");
    fireEvent.click(screen.getByRole("button", { name: /Planta/ }));
    const rua = (await screen.findByTestId("planta")).querySelector(".planta-van")!;
    expect(rua.querySelector("svg.planta-van-img")).toBeTruthy();
    expect(rua.textContent).toContain("2 pets de 8 lugares");
    expect(rua.textContent).toContain("Nick, Toddy");
  });

  it("CSS: ficha em coluna própria no computador, placa escura no cômodo aberto, tudo por token e sem largura fixa que estoure no celular", () => {
    const c = css("planta-157.css");
    expect(c).toMatch(/@media \(min-width: 1101px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\) 356px/);
    expect(c).toMatch(/\.planta-comodo\.aberto > header\.placa \{[^}]*background: var\(--barra\)/);
    expect(c).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(c).toMatch(/\.planta-van \{[^}]*grid-template-columns: auto minmax\(0, 1fr\)/);
    expect(c).toMatch(/@media \(max-width: 720px\)[\s\S]*\.planta-van \{ grid-template-columns: minmax\(0, 1fr\)/);
    expect(readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8")).toContain("planta-157.css");
  });
});

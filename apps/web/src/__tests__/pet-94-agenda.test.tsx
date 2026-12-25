import type { Appointment, AppointmentStatus, ServiceLine } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));

const line: ServiceLine = "creche";
const appt = (id: string, start: string): Appointment => ({
  id,
  status: "confirmado" as AppointmentStatus,
  startsAt: start,
  endsAt: new Date(new Date(start).getTime() + 3_600_000).toISOString(),
  price: 0,
  notes: "",
  client: { id: "c1", name: "Ana Souza", phone: "" },
  pet: { id: "p1", name: "Thor", species: "cao", breed: "" },
  service: { id: "s1", name: "Banho e tosa", serviceLine: line, occupiesSlot: false },
  employee: null,
  saleId: null,
  source: "balcao",
  withTransport: false,
  transportPrice: null,
  overCapacity: false,
  overCapacityBy: null,
  overCapacityAt: null,
});
const TODAY = new Date();
const at = (h: number) => new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate(), h, 0).toISOString();
const LIST = [appt("1", at(9)), appt("2", at(10)), appt("3", at(11)), appt("4", at(12))];

vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => LIST) },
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
import { agendaApi } from "@/lib/api";

afterEach(cleanup);

describe("PET-94 agenda /app/agenda/", () => {
  it("cada cartão fica na altura do próprio horário", async () => {
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".col .appt").length).toBe(4));
    // só os cartões da grade (a lista do dia abaixo também nomeia os pets)
    const cards = Array.from(container.querySelectorAll(".col .appt")) as HTMLElement[];
    expect(cards.length).toBe(4);
    for (const c of cards) expect(c.style.left).toBe("calc(0% + 3px)");
    // uma hora de diferença entre os atendimentos é uma hora de distância na grade
    const [a, b, c] = cards.map((el) => parseFloat(el.style.top));
    expect(b! - a!).toBeCloseTo(c! - b!);
    expect(b! - a!).toBeCloseTo(parseFloat(cards[0]!.style.height) + 3);
  });

  it("atendimento antes da abertura puxa o começo da grade, e os que coincidem ficam lado a lado", async () => {
    vi.mocked(agendaApi.list).mockResolvedValueOnce([appt("5", at(7)), appt("6", at(9)), appt("7", at(9))]);
    const { container } = render(<AgendaBoard />);
    await screen.findAllByText("07:00");
    const first = container.querySelector(".hours span") as HTMLElement;
    expect([first.textContent, first.style.top]).toEqual(["07:00", "14px"]);
    const cards = Array.from(container.querySelectorAll(".col .appt")) as HTMLElement[];
    expect(cards[0]!.style.top).toBe("14px");
    expect(cards.slice(1).map((el) => el.style.left)).toEqual(["calc(0% + 3px)", "calc(50% + 3px)"]);
  });

  it("a grade tem espaço no topo para o 08:00 e coluna de 240 px com alvos de 44 px", async () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/grid-template-columns: 56px repeat\(var\(--cols\), minmax\(240px, 1fr\)\)/);
    expect(css).toMatch(/\.appt \{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.agenda \.icon-btn \{\s*width: 44px;\s*height: 44px;\s*\}/);
    render(<AgendaBoard />);
    await screen.findByText("Sem profissional");
    // o rótulo 08:00 sai a 14 px do topo da grade (TOP), abaixo do cabeçalho fixo
    const label = screen.getByText("08:00");
    expect((label as HTMLElement).style.top).toBe("14px");
  });

  it("horário e nome do pet ficam na mesma linha e o serviço numa linha menor (PET-34)", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.appt \{\s*grid-template-columns: auto minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.appt small \{\s*grid-column: 1 \/ -1;/);
  });
});
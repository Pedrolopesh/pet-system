import type { DayOccupancy } from "@petsystem/contracts";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VagasDaSemana } from "@/components/creche/ReservasVagas";

const api = vi.hoisted(() => ({ occupancy: vi.fn(), calendar: vi.fn() }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ children, href, className }: { children: unknown; href: string; className?: string }) => (
    <a href={href} className={className}>
      {children as never}
    </a>
  ),
}));
vi.mock("@/lib/session", () => ({ useSession: () => ({ can: () => true }) }));
vi.mock("@/lib/api", () => ({
  capacityApi: { occupancy: api.occupancy },
  calendarApi: { list: api.calendar, create: vi.fn() },
}));

const dia = (day: string, van: number | null): DayOccupancy =>
  ({
    day,
    daycare: { used: 7, limit: 20 },
    boarding: { used: 1, limit: 6 },
    transport: { used: 3, limit: van },
    exception: null,
  }) as DayOccupancy;
const dias = (van: number | null) => ["2026-12-28", "2026-12-29", "2026-12-30"].map((d) => dia(d, van));

describe("PET-210 · Vagas por dia: aviso único da van", () => {
  afterEach(cleanup);

  it("sem capacidade: 1 aviso acima da lista, botão Definir para Configurações > Transporte e nenhuma linha repete o texto", async () => {
    api.occupancy.mockResolvedValue(dias(null));
    api.calendar.mockResolvedValue([]);
    render(<VagasDaSemana today="2026-12-28" />);
    const aviso = await screen.findAllByText(/Capacidade da van não definida/);
    expect(aviso).toHaveLength(1);
    const definir = screen.getByRole("link", { name: "Definir" });
    expect(definir.getAttribute("href")).toBe("/app/configuracoes/#transporte");
    expect(screen.queryByText(/Van \d+\/\d+/)).toBeNull();
    const lista = document.querySelector(".rv-dias")!;
    expect(aviso[0]!.closest(".rv-aviso-van")!.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("com capacidade: cada linha mostra 'Van x/y' e o aviso não aparece", async () => {
    api.occupancy.mockResolvedValue(dias(10));
    api.calendar.mockResolvedValue([]);
    render(<VagasDaSemana today="2026-12-28" />);
    await waitFor(() => expect(screen.getAllByText("Van 3/10")).toHaveLength(3));
    expect(screen.queryByText(/Capacidade da van não definida/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Definir" })).toBeNull();
  });
});

import type { CarStatus } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const car = (extra: Partial<CarStatus> = {}): CarStatus => ({
  appointmentId: "a1",
  petName: "Thor",
  carState: "aguardando",
  pickupForecastAt: "2026-12-31T10:30:00.000Z",
  dropoffForecastAt: "2026-12-31T20:00:00.000Z",
  carLeftAt: null,
  carPickedAt: null,
  carDroppedAt: null,
  stopsBefore: 0,
  lateMinutes: null,
  ...extra,
});

const agenda = vi.hoisted(() => ({ car: vi.fn(), setCar: vi.fn() }));
const tutor = vi.hoisted(() => ({ car: vi.fn() }));
vi.mock("@/lib/api", () => ({ agendaApi: agenda }));
vi.mock("@/lib/tutor", () => ({ tutorApi: tutor }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

import { CarroNaAgenda } from "@/components/app/CarroNaAgenda";
import { CarroDoTutor } from "@/components/portal/CarroDoTutor";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-197 carro", () => {
  it("agenda: a equipe avança o carro de saiu a entregou", async () => {
    agenda.car.mockResolvedValue(car());
    agenda.setCar.mockResolvedValue(car({ carState: "saiu" }));
    render(<CarroNaAgenda appointmentId="a1" />);
    fireEvent.click(await screen.findByRole("button", { name: "O carro saiu" }));
    await waitFor(() => expect(agenda.setCar).toHaveBeenCalledWith("a1", "saiu"));
    expect(await screen.findByRole("button", { name: "Pegou o pet" })).toBeTruthy();
    expect(screen.getByText("Carro a caminho")).toBeTruthy();
  });

  it("portal: mostra previsão, estado com paradas que faltam e o texto de atraso", async () => {
    tutor.car.mockResolvedValue([car({ carState: "saiu", stopsBefore: 2, lateMinutes: 17 })]);
    render(<CarroDoTutor slug="ctd" />);
    expect(await screen.findByText("Saiu · faltam 2 paradas")).toBeTruthy();
    expect(screen.getByText(/Busca prevista às/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("17 minutos de atraso");
  });

  it("portal: sem atendimento com transporte hoje não mostra nada", async () => {
    tutor.car.mockResolvedValue([]);
    const { container } = render(<CarroDoTutor slug="ctd" />);
    await waitFor(() => expect(tutor.car).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});

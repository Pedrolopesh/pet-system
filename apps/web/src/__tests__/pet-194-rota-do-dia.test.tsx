import type { TransportRoute } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = (leg: "ida" | "volta", stops: TransportRoute["stops"], suggested = true): TransportRoute => ({
  day: "2026-12-30",
  leg,
  suggested,
  settings: {
    pickupStart: "07:00",
    pickupEnd: "08:00",
    returnStart: "15:00",
    returnEnd: "17:00",
    minutesPerStop: 15,
    warnStops: 2,
    lateMinutes: 15,
    orderRoles: ["dono", "gerente", "motorista"],
    emailWithoutPush: true,
  },
  stops,
});

const stop = (id: string, petName: string, clientName: string, extra: Partial<TransportRoute["stops"][number]> = {}) => ({
  id,
  appointmentId: `appt-${id}`,
  position: 1,
  status: "pendente" as const,
  species: "cao" as const,
  address: "Rua A, 100",
  petName,
  clientName,
  estimatedAt: "2026-12-30T10:00:00.000Z",
  actualAt: null,
  warn: false,
  late: false,
  ...extra,
});

const ida = route("ida", [
  stop("s1", "Thor", "Ana", { estimatedAt: "2026-12-30T10:00:00.000Z" }),
  stop("s2", "Rex", "Bruno", { estimatedAt: "2026-12-30T10:15:00.000Z" }),
  stop("s3", "Mel", "Carla", { estimatedAt: "2026-12-30T10:30:00.000Z", species: "gato" }),
]);
const volta = route("volta", [
  stop("v1", "Thor", "Ana", { estimatedAt: "2026-12-30T18:00:00.000Z" }),
  stop("v2", "Rex", "Bruno", { estimatedAt: "2026-12-30T18:15:00.000Z" }),
]);

const routeMock = vi.fn(async (_day: string, leg: "ida" | "volta") => (leg === "ida" ? ida : volta));
const reorderMock = vi.fn(async (_day: string, leg: "ida" | "volta", ids: string[]) => {
  const base = leg === "ida" ? ida : volta;
  return { ...base, suggested: false, stops: ids.map((id) => base.stops.find((s) => s.id === id)!) };
});
const markMock = vi.fn(async (id: string, status: string) => {
  const base = ida.stops.find((s) => s.id === id) ? ida : volta;
  return {
    ...base,
    stops: base.stops.map((s) => (s.id === id ? { ...s, status, actualAt: "2026-12-30T10:22:00.000Z" } : s)),
  };
});

vi.mock("@/lib/api", () => ({
  transportApi: {
    route: (...args: [string, "ida" | "volta"]) => routeMock(...args),
    reorder: (...args: [string, "ida" | "volta", string[]]) => reorderMock(...args),
    markStop: (...args: [string, string]) => markMock(...args),
  },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

import { RotaDoDia, previewAt } from "@/components/creche/RotaDoDia";
// O dia da rota vem do relógio: fixa a data para o teste não depender de quando ele roda (o CI roda em UTC).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
});


afterEach(() => {
  vi.useRealTimers();
  cleanup();
  routeMock.mockClear();
  reorderMock.mockClear();
  markMock.mockClear();
});

describe("PET-194 rota do dia", () => {
  it("mostra ida e volta lado a lado, com ordem sugerida e previsão", async () => {
    render(<RotaDoDia />);
    expect(await screen.findByRole("heading", { name: /Ida/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Volta/ })).toBeTruthy();
    expect(screen.getAllByText("Ordem sugerida")).toHaveLength(2);
    expect(screen.getAllByText("Thor")).toHaveLength(2);
    expect(screen.getAllByText("Ana").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Rua A, 100").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Peguei" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Entreguei" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Pulada" }).length).toBeGreaterThan(0);
  });

  it("marcar peguei grava a hora real e atualiza a tela", async () => {
    render(<RotaDoDia />);
    await screen.findByRole("heading", { name: /Ida/ });
    fireEvent.click(screen.getAllByRole("button", { name: "Peguei" })[0]!);
    await waitFor(() => expect(markMock).toHaveBeenCalledWith("s1", "peguei"));
    expect(await screen.findByText(/Marcado às/)).toBeTruthy();
  });

  it("mover para baixo reordena pela API e tira a etiqueta sugerida", async () => {
    render(<RotaDoDia />);
    await screen.findByRole("heading", { name: /Ida/ });
    fireEvent.click(screen.getAllByRole("button", { name: "Mover Thor para baixo" })[0]!);
    await waitFor(() => expect(reorderMock).toHaveBeenCalledWith("2026-12-30", "ida", ["s2", "s1", "s3"]));
    await waitFor(() => expect(screen.getAllByText("Ordem sugerida")).toHaveLength(1));
  });

  it("dia sem transporte mostra um aviso único, sem lista de paradas", async () => {
    routeMock.mockResolvedValueOnce(route("ida", [])).mockResolvedValueOnce(route("volta", []));
    render(<RotaDoDia />);
    expect(await screen.findByTestId("rota-sem-transporte")).toBeTruthy();
    expect(screen.getByText("Sem transporte hoje")).toBeTruthy();
    expect(screen.getByText("0 buscas · 0 entregas hoje")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Ida/ })).toBeNull();
  });

  it("pet sem endereço mostra Sem endereço e mantém a parada", async () => {
    routeMock.mockResolvedValueOnce(
      route("ida", [stop("s9", "Nina", "Gabi", { address: "" })]),
    ).mockResolvedValueOnce(route("volta", []));
    render(<RotaDoDia />);
    expect(await screen.findByText("Sem endereço")).toBeTruthy();
    expect(screen.getByText("Nina")).toBeTruthy();
  });

  // Sem fuso definido o CI roda em UTC; com outro fuso, a hora local muda (ver o teste de Brasília).
  it.skipIf(Intl.DateTimeFormat().resolvedOptions().timeZone !== "UTC")("previewAt: Bruno marcado às 7h22 deixa Carla às 7h37", () => {
    const stops = [
      stop("a", "Ana", "Ana", { status: "peguei", actualAt: "2026-12-30T10:00:00.000Z" }),
      stop("b", "Bruno", "Bruno", { status: "peguei", actualAt: "2026-12-30T10:22:00.000Z" }),
      stop("c", "Carla", "Carla", { estimatedAt: null }),
    ];
    expect(previewAt(stops, ["a", "b", "c"], "c", "ida", ida)).toBe("10:37");
  });

  // Trava o fuso: 10:22Z é 07:22 em Brasília; a previsão tem de sair em hora local,
  // não em UTC (o bug antigo mostrava 10:37 no Brasil).
  it.skipIf(Intl.DateTimeFormat().resolvedOptions().timeZone !== "America/Sao_Paulo")("previewAt no fuso de Brasília mostra a hora local", () => {
    const stops = [
      stop("a", "Ana", "Ana", { status: "peguei", actualAt: "2026-12-30T10:00:00.000Z" }),
      stop("b", "Bruno", "Bruno", { status: "peguei", actualAt: "2026-12-30T10:22:00.000Z" }),
      stop("c", "Carla", "Carla", { estimatedAt: null }),
    ];
    expect(previewAt(stops, ["a", "b", "c"], "c", "ida", ida)).toBe("07:37");
  });
});

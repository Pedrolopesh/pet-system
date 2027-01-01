import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/app/PageHeader", () => ({
  PageHeader: ({ title }: { title: string }) => <h2>{title}</h2>,
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: {
    rules: vi.fn(async () => ({
      daycareSlots: 25, boardingSlots: 6, vanSeats: 8, overbookPercent: 110, overbookOnVagas: true, blockExpiredVaccine: false,
      attendantCanConfirm: false, responseHours: 24, vanWeekdays: [1], closedWeekdays: [0], puppyMaxMonths: 12, smallMaxKg: 10, mediumMaxKg: 20,
      turmaSlotsFilhotes: null, turmaSlotsPequenos: null, turmaSlotsMedios: null, turmaSlotsGrandes: null,
    })),
    updateRules: vi.fn(),
    get: vi.fn(async () => ({ members: [] })),
  },
  calendarApi: {
    list: vi.fn(async () => [{ id: "c1", kind: "sem_creche", startDay: "2026-12-24", endDay: null, title: "Natal", description: "Véspera" }]),
  },
}));

import { RulesSettingsCard } from "@/components/app/RulesSettingsCard";
import { when } from "@/lib/format";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PET-151 · correções da revisão", () => {
  it("Dias fechados: às 23h30 de Brasília do dia 24, o dia 24 ainda aparece (hoje não é o de UTC)", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T02:30:00Z") });
    render(<RulesSettingsCard tela creche canEdit />);
    expect(await screen.findByText("Véspera")).toBeTruthy();
    expect(screen.getByText(/24 de dezembro/)).toBeTruthy();
  });

  it("data da conversa sai como 25/12, 15:51, sem ponto nem vírgula a mais", () => {
    const texto = when("2026-12-25T15:51:00", new Date("2027-02-01T12:00:00"));
    expect(texto).toBe("25/12, 15:51");
  });
});

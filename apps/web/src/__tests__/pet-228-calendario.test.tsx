import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tutor = vi.hoisted(() => ({ diary: vi.fn(), calendar: vi.fn() }));
vi.mock("@/lib/tutor", () => ({ tutorApi: tutor }));

import { diasDoMes, TutorCalendario } from "@/components/portal/TutorCalendario";

const post = (id: string, day: string, caption: string) => ({
  id, day, caption, createdAt: `${day}T13:00:00.000Z`, origin: "manual", pets: [], media: [],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-30T15:00:00"));
  tutor.diary.mockResolvedValue([post("1", "2026-12-30", "Passeio no quintal"), post("2", "2026-12-15", "Banho")]);
  tutor.calendar.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const pets = [{ id: "p1", name: "Mel" }];

describe("PET-228 calendário do pet", () => {
  it("monta as semanas de segunda a domingo", () => {
    const dias = diasDoMes("2026-12");
    expect(dias[0]).toBe("2026-11-30");
    expect(dias.at(-1)).toBe("2027-01-03");
    expect(dias).toHaveLength(35);
  });

  it("marca só os dias com postagem e abre o dia", async () => {
    render(<TutorCalendario slug="ctd" pets={pets} />);
    const mes = await screen.findByRole("region", { name: "Dezembro de 2026" });
    expect(within(mes).getAllByRole("button", { name: /, com registro/ })).toHaveLength(2);
    fireEvent.click(within(mes).getByRole("button", { name: /^15 de dezembro, com registro/ }));
    expect(await screen.findByText("Banho")).toBeTruthy();
    expect(screen.queryByText("Passeio no quintal")).toBeNull();
    expect(tutor.diary).toHaveBeenCalledWith("ctd", "p1");
  });

  it("dia sem postagem informa que não há registro", async () => {
    render(<TutorCalendario slug="ctd" pets={pets} />);
    fireEvent.click(await screen.findByRole("button", { name: /^16 de dezembro, sem registro/ }));
    expect(screen.getByText("Nenhuma foto ou vídeo neste dia.")).toBeTruthy();
  });
});

import type { Appointment, TutorAppointment } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const photoApi = vi.fn();
const removeApi = vi.fn();
vi.mock("@/lib/api", () => ({
  agendaApi: { photo: (...a: unknown[]) => photoApi(...a), removePhoto: (...a: unknown[]) => removeApi(...a) },
  diaryApi: { settings: () => Promise.resolve({ config: { momentBanho: true } }) },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
const freshApi = vi.fn();
vi.mock("@/lib/tutor", () => ({ tutorApi: { appointmentPhoto: (...a: unknown[]) => freshApi(...a) } }));

import { BanhoPanel } from "@/components/app/BanhoPanel";
import { BanhoEstado, banhoTexto } from "@/components/portal/BanhoEstado";

// 17:05 e 18:10 no fuso do teste (o componente lê a hora local, como o resto do app).
const at = (h: number, m: number) => new Date(2026, 10, 11, h, m).toISOString();

const staff = (over: Partial<Appointment> = {}): Appointment => ({
  id: "a1",
  status: "em_atendimento",
  startsAt: at(17, 0),
  endsAt: at(18, 0),
  price: 5000,
  notes: "",
  client: { id: "c1", name: "Ana", phone: "" },
  pet: { id: "p1", name: "Thor", species: "cao", breed: "" },
  service: { id: "s1", name: "Banho", serviceLine: "creche", occupiesSlot: false, serviceKind: "banho" },
  employee: null,
  saleId: null,
  source: "balcao",
  withTransport: false,
  transportPrice: null,
  overCapacity: false,
  overCapacityBy: null,
  overCapacityAt: null,
  startedAt: at(17, 5),
  readyAt: null,
  photoUrl: null,
  ...over,
});

const tutor = (over: Partial<TutorAppointment> = {}): TutorAppointment => ({
  id: "a1",
  startsAt: at(17, 0),
  endsAt: at(18, 0),
  status: "em_atendimento",
  service: "Banho",
  pet: { id: "p1", name: "Thor" },
  professional: null,
  price: 5000,
  cancellable: false,
  serviceKind: "banho",
  startedAt: at(17, 5),
  readyAt: null,
  photoUrl: null,
  ...over,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("banho no portal do tutor (PET-235)", () => {
  it("em andamento mostra a hora de início; pronto mostra 'Pronto às' e a foto", () => {
    expect(banhoTexto(tutor())).toBe("Em andamento desde 17:05");
    expect(banhoTexto(tutor({ status: "pronto", readyAt: at(18, 10) }))).toBe("Pronto às 18:10");
    render(<BanhoEstado slug="loja" appointment={tutor({ status: "pronto", readyAt: at(18, 10), photoUrl: "https://x.test/foto" })} />);
    expect(screen.getByText("Pronto às 18:10")).toBeTruthy();
    expect((screen.getByAltText("Thor depois do banho") as HTMLImageElement).src).toBe("https://x.test/foto");
  });

  it("link vencido: pede um link novo uma vez", async () => {
    freshApi.mockResolvedValue({ photoUrl: "https://x.test/nova" });
    render(<BanhoEstado slug="loja" appointment={tutor({ status: "pronto", readyAt: at(18, 10), photoUrl: "https://x.test/velha" })} />);
    fireEvent.error(screen.getByAltText("Thor depois do banho"));
    await waitFor(() => expect((screen.getByAltText("Thor depois do banho") as HTMLImageElement).src).toBe("https://x.test/nova"));
    expect(freshApi).toHaveBeenCalledWith("loja", "a1");
  });
});

describe("banho no detalhe da equipe (PET-235)", () => {
  it("mostra início e fim e deixa anexar a foto com o atendimento em andamento", async () => {
    const changed = vi.fn();
    photoApi.mockResolvedValue(staff({ photoUrl: "https://x.test/f" }));
    const { container } = render(<BanhoPanel appointment={staff()} onChanged={changed} />);
    expect(screen.getByText("Início do banho")).toBeTruthy();
    expect(screen.getByText("17:05")).toBeTruthy();
    const file = new File(["x"], "pet.jpg", { type: "image/jpeg" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(photoApi).toHaveBeenCalledWith("a1", file);
  });

  it("antes de começar não oferece a foto; com foto oferece trocar e remover", () => {
    const { rerender } = render(<BanhoPanel appointment={staff({ status: "confirmado", startedAt: null })} onChanged={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /foto/i })).toBeNull();
    rerender(<BanhoPanel appointment={staff({ photoUrl: "https://x.test/f" })} onChanged={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Trocar a foto/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Remover foto/ })).toBeTruthy();
  });
});

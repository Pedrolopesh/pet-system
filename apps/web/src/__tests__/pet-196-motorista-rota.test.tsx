import type { DriverRouteToday, TransportRoute, TransportStop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ depart: vi.fn(), mark: vi.fn() }));
vi.mock("@/lib/motorista", async (orig) => ({
  ...(await orig<typeof import("@/lib/motorista")>()),
  driverApi: { ...api, today: vi.fn(), verify: vi.fn() },
}));

import { MotoristaRota } from "@/components/motorista/MotoristaRota";
import { mapsUrl } from "@/lib/motorista";

const settings = {
  pickupStart: "07:00",
  pickupEnd: "08:00",
  returnStart: "15:00",
  returnEnd: "17:00",
  minutesPerStop: 15,
  warnStops: 2,
  lateMinutes: 15,
  orderRoles: ["dono", "gerente", "motorista"] as TransportRoute["settings"]["orderRoles"],
  emailWithoutPush: true,
  goEarly: true,
};
const stop = (id: string, pos: number, pet: string, extra: Partial<TransportStop> = {}): TransportStop => ({
  id,
  appointmentId: `a-${id}`,
  position: pos,
  status: "pendente",
  species: "cao",
  address: `Rua ${pet}, ${pos}00`,
  petName: pet,
  clientName: `Tutor de ${pet}`,
  estimatedAt: `2026-12-31T1${pos}:00:00.000Z`,
  actualAt: null,
  skipReason: null,
  warn: false,
  late: false,
  ...extra,
});
const route = (leg: "ida" | "volta", stops: TransportStop[], extra: Partial<TransportRoute> = {}): TransportRoute => ({
  day: "2026-12-31",
  leg,
  suggested: true,
  departedAt: null,
  settings,
  stops,
  ...extra,
});
const today = (ida: TransportRoute, volta: TransportRoute, goEarly = true): DriverRouteToday => ({
  day: "2026-12-31",
  driverName: "Wesley Pinto",
  goEarly,
  ida,
  volta,
});
const fresh = () =>
  today(
    route("ida", [stop("s1", 1, "Thor"), stop("s2", 2, "Rex"), stop("s3", 3, "Mel")]),
    route("volta", [stop("v1", 1, "Thor"), stop("v2", 2, "Rex")]),
  );

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-196 motorista no celular", () => {
  it("tela 06: início do dia com 'Saí da creche', que só grava a hora e abre a rota", async () => {
    const first = fresh();
    api.depart.mockResolvedValue({ ...first.ida, departedAt: "2026-12-31T10:00:00.000Z" });
    render(<MotoristaRota token="tk" initial={first} onExpired={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Início do dia" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Saí da creche/ }));
    await waitFor(() => expect(api.depart).toHaveBeenCalledWith("tk", "ida"));
    expect(await screen.findByRole("heading", { name: "Ida em andamento" })).toBeTruthy();
    expect(screen.getByText(/Saiu da creche às/)).toBeTruthy();
    // Não trava: Peguei continua liberado.
    expect(screen.getAllByRole("button", { name: /Peguei/ }).length).toBeGreaterThan(0);
  });

  it("tela 07: um toque grava peguei; 'Ir antes' aparece nas paradas fora da ordem; endereço abre no mapa", async () => {
    const first = fresh();
    api.mark.mockResolvedValue(
      route("ida", [
        stop("s1", 1, "Thor"),
        stop("s2", 2, "Rex", { status: "peguei", actualAt: "2026-12-31T10:22:00.000Z" }),
        stop("s3", 3, "Mel"),
      ]),
    );
    render(<MotoristaRota token="tk" initial={first} onExpired={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver a rota" }));
    expect(screen.getAllByRole("button", { name: "Peguei" })).toHaveLength(1);
    const early = screen.getAllByRole("button", { name: "Ir antes: Peguei" });
    expect(early).toHaveLength(2);
    const link = screen.getByRole("link", { name: /Rua Thor, 100/ });
    expect(link.getAttribute("href")).toBe(mapsUrl("Rua Thor, 100"));
    expect(link.getAttribute("href")).toContain("maps");
    fireEvent.click(early[0]!);
    await waitFor(() => expect(api.mark).toHaveBeenCalledWith("tk", "s2", "peguei"));
    expect(await screen.findByText(/Pegou às/)).toBeTruthy();
  });

  it("tela 07 travada: sem 'Ir antes', só a próxima parada tem botão", () => {
    const f = fresh();
    render(<MotoristaRota token="tk" initial={{ ...f, goEarly: false, ida: { ...f.ida, settings: { ...settings, goEarly: false } } }} onExpired={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver a rota" }));
    expect(screen.getByText("Ordem travada pela creche")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ir antes/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Peguei" })).toHaveLength(1);
  });

  it("modal Pular parada: sem motivo o botão não grava; com motivo grava pulada", async () => {
    const f = fresh();
    api.mark.mockResolvedValue(
      route("ida", [stop("s1", 1, "Thor", { status: "pulada", skipReason: "Ninguém em casa" }), stop("s2", 2, "Rex"), stop("s3", 3, "Mel")]),
    );
    render(<MotoristaRota token="tk" initial={f} onExpired={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver a rota" }));
    fireEvent.click(screen.getByRole("button", { name: "Pular parada de Thor" }));
    const confirm = screen.getByRole("button", { name: "Pular parada" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "   " } });
    expect(confirm.disabled).toBe(true);
    expect(api.mark).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Ninguém em casa" } });
    fireEvent.click(screen.getByRole("button", { name: "Pular parada" }));
    await waitFor(() => expect(api.mark).toHaveBeenCalledWith("tk", "s1", "pulada", "Ninguém em casa"));
    expect(await screen.findByText(/Pulada: Ninguém em casa/)).toBeTruthy();
  });

  it("tela 08: volta em andamento tem 'Entreguei' por parada", () => {
    const f = fresh();
    const done = f.ida.stops.map((s) => ({ ...s, status: "peguei" as const, actualAt: "2026-12-31T10:10:00.000Z" }));
    render(<MotoristaRota token="tk" initial={{ ...f, ida: { ...f.ida, stops: done } }} onExpired={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Volta em andamento" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entreguei" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Peguei" })).toBeNull();
  });

  it("tela 09: tudo entregue lista as paradas, sem ação nova", () => {
    const f = fresh();
    const idaDone = f.ida.stops.map((s) => ({ ...s, status: "peguei" as const, actualAt: "2026-12-31T10:10:00.000Z" }));
    const voltaDone = f.volta.stops.map((s) => ({ ...s, status: "entreguei" as const, actualAt: "2026-12-31T18:00:00.000Z" }));
    render(
      <MotoristaRota
        token="tk"
        initial={{ ...f, ida: { ...f.ida, stops: idaDone }, volta: { ...f.volta, stops: voltaDone } }}
        onExpired={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "Volta · tudo entregue" })).toBeTruthy();
    expect(screen.getByText("Todos entregues")).toBeTruthy();
    expect(screen.getAllByText(/Entregou às/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Entreguei|Pular/ })).toBeNull();
  });

  it("sem internet o toque não grava: a parada continua pendente e a tela avisa", async () => {
    api.mark.mockRejectedValue(Object.assign(new Error("Sem conexão. Confira a internet e tente de novo."), { status: 0, code: "NETWORK" }));
    render(<MotoristaRota token="tk" initial={fresh()} onExpired={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver a rota" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Peguei" })[0]!);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Peguei/ }).length).toBe(3);
  });
});

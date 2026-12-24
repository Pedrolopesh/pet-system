import type { Quote, QuoteOptions } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ shop: vi.fn(), me: vi.fn(), options: vi.fn(), quote: vi.fn() }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("loja=creche") }));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/tutor", () => ({
  publicApi: { shop: api.shop },
  tutorApi: { me: api.me },
  requestsApi: { options: api.options, quote: api.quote },
  tutorToken: { get: () => "t" },
}));
vi.mock("@/components/portal/PortalFrame", () => ({
  PortalFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { TutorReservas } from "@/components/portal/TutorReservas";

// Datas longe no futuro: o teste não vence.
const START = "2099-03-10";
const CLOSED = "2099-03-12";

const offer = (productId: string, name: string) => ({ productId, name, price: 8000, note: "" });
const options = (noVanDays: string[] = []): QuoteOptions => ({
  shopName: "Creche",
  pets: [{ id: "p1", name: "Thor", breed: "" }],
  daycare: offer("d", "Diária"),
  half: null,
  hotel: offer("h", "Hotel"),
  extras: [],
  transport: [offer("t", "Van")],
  prices: [],
  closedDays: [],
  noVanDays,
  customerSince: 2026,
});
const quote: Quote = { lines: [], total: 0, nights: 1, days: 1, checks: [], blocked: null, notes: [], plan: null };

beforeEach(() => {
  api.shop.mockReset().mockResolvedValue({ name: "Creche" });
  api.me.mockReset().mockResolvedValue({ client: { name: "Ana" } });
  api.options.mockReset().mockResolvedValue(options());
  api.quote.mockReset().mockResolvedValue(quote);
});
afterEach(cleanup);

const entrada = () => screen.findByLabelText("Entrada") as Promise<HTMLInputElement>;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const lastQuote = () => api.quote.mock.calls.at(-1)?.[1] as Record<string, unknown>;

describe("PET-115 portal do tutor, datas do hotel", () => {
  it("aguenta a data vazia, pela metade e com ano gigante enquanto a pessoa digita", async () => {
    render(<TutorReservas />);
    const input = await entrada();
    for (const value of [START, "", "0002-03-10", "0020-03-10", "0209-03-10", "275760-01-01", ""]) type(input, value);
    expect(screen.getByRole("heading", { name: "Monte o orçamento" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Enviar pedido de reserva" }) as HTMLButtonElement).disabled).toBe(true);

    type(input, START);
    expect((screen.getByLabelText("Saída") as HTMLInputElement).value).toBe("2099-03-11");
    await waitFor(() => expect(lastQuote()).toMatchObject({ startDay: START, endDay: "2099-03-11" }));
  });

  it("não quebra ao trocar para Creche e voltar com a data vazia", async () => {
    render(<TutorReservas />);
    type(await entrada(), "");
    fireEvent.click(screen.getByRole("radio", { name: "Creche" }));
    type(screen.getByLabelText("Dia da creche"), "");
    fireEvent.click(screen.getByRole("radio", { name: "Hotel" }));
    expect(screen.getByLabelText("Entrada")).toBeTruthy();
  });
});

describe("PET-116 textos do orçamento", () => {
  it("uma noite aparece como '1 noite'", async () => {
    api.quote.mockResolvedValue({
      ...quote,
      lines: [{ kind: "hotel", productId: "h", label: "Hotel", qty: 1, unit: 8000, total: 8000 }],
    });
    render(<TutorReservas />);
    type(await entrada(), START);
    expect(await screen.findByText(/^1 noite ×/)).toBeTruthy();
    expect(screen.queryByText(/1 noites/)).toBeNull();
  });

  it("entrada no passado diz que a data já passou", async () => {
    render(<TutorReservas />);
    type(await entrada(), "2020-01-10");
    expect(screen.getByRole("alert").textContent).toContain("A data de entrada já passou.");
    type(screen.getByLabelText("Entrada"), START);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("PET-115 portal do tutor, van fechada", () => {
  it("não oferece a ida na entrada sem van, e desmarca o que já estava marcado", async () => {
    api.options.mockResolvedValue(options([CLOSED]));
    render(<TutorReservas />);
    const input = await entrada();
    type(input, START);
    type(screen.getByLabelText("Saída"), "2099-03-15");
    fireEvent.click(screen.getByRole("checkbox", { name: /Transporte, ida/ }));
    await waitFor(() => expect(lastQuote()).toMatchObject({ ida: true }));

    type(input, CLOSED);
    expect(screen.queryByRole("checkbox", { name: /Transporte, ida/ })).toBeNull();
    expect(screen.getByRole("checkbox", { name: /Transporte, volta/ })).toBeTruthy();
    expect(screen.getByText(/Sem van em/)).toBeTruthy();
    await waitFor(() => expect(lastQuote()).toMatchObject({ startDay: CLOSED, ida: false }));
  });

  it("na creche, o dia sem van não tem opção de transporte", async () => {
    api.options.mockResolvedValue(options([CLOSED]));
    render(<TutorReservas />);
    await entrada();
    fireEvent.click(screen.getByRole("radio", { name: "Creche" }));
    type(screen.getByLabelText("Dia da creche"), CLOSED);
    expect(screen.queryByRole("checkbox", { name: /Transporte/ })).toBeNull();
  });
});

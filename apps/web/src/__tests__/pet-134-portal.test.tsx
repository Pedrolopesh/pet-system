import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("loja=dog-feliz"), useRouter: () => ({ push: vi.fn() }) }));

const hora = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const appt = (id: string, serviceKind: string | null, service: string, startMin: number, endMin: number, status = "confirmado", pet = { id: "p1", name: "Luna" }) => ({
  id,
  startsAt: hora(startMin),
  endsAt: hora(endMin),
  status,
  service,
  serviceKind,
  pet,
  professional: null,
  price: 50,
  cancellable: true,
});
const upcoming = [
  appt("a1", "banho", "Banho pequeno", -30, 30, "em_atendimento"),
  appt("a2", "creche", "Diária", 60 * 24, 60 * 30),
  appt("a3", "hotel", "Pernoite", -60, 60 * 72, "em_atendimento", { id: "p2", name: "Frida" }),
  appt("a4", null, "Consulta", 60 * 5, 60 * 6),
  // marcada para agora, mas o pet ainda não deu entrada: não é "Agora"
  appt("a5", "creche", "Diária", -120, 60 * 8, "agendado", { id: "p3", name: "Thor" }),
];
const me = vi.fn(() =>
  Promise.resolve({
    client: { name: "Ana Souza" },
    pets: [{ id: "p1", name: "Luna", species: "gato", breed: "", vaccines: [] }],
    upcoming,
    past: [],
    notices: [],
  }),
);
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  publicApi: { shop: () => Promise.resolve({ name: "Creche Teste", isDemo: false, cancelNoticeHours: 24, businessTypes: ["creche"] }) },
  tutorApi: { me: () => me() },
  tutorToken: { get: () => "t", set: vi.fn(), clear: vi.fn() },
}));

import { TutorArea } from "@/components/portal/TutorArea";
import { ToastProvider } from "@/lib/toast";

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe("PET-134 · portal do tutor com o card do serviço", () => {
  it("'Agora' e 'Próximos dias' usam o mesmo card, com o serviço que a API mandou", async () => {
    render(
      <ToastProvider>
        <TutorArea />
      </ToastProvider>,
    );
    const agora = await screen.findByRole("heading", { name: "Agora" });
    const secao = within(agora.closest("section")!);
    // só quem já deu entrada: dois pets aparecem, e o agendado sem entrada (Thor) não
    const cardsAgora = secao.getAllByTestId("card-servico");
    expect(cardsAgora.map((c) => c.getAttribute("data-servico"))).toEqual(["banho", "hotel"]);
    expect(secao.queryByText("Thor")).toBeNull();
    expect(cardsAgora[0]!.textContent).toContain("Luna");
    // hotel com saída em outro dia mostra a data, não só a hora
    expect(cardsAgora[1]!.textContent).toMatch(/até .*\d{1,2}.*,/);
    const linhas = screen.getAllByTestId("card-servico").filter((c) => c.getAttribute("data-tamanho") === "linha");
    expect(linhas.map((c) => c.getAttribute("data-servico"))).toEqual(["banho", "creche", "hotel", "creche"]);
    // a data fica no fluxo, ao lado do nome, e não solta por cima dele
    expect(linhas[0]!.querySelector(".cs-linha-nome .cs-hora")).toBeTruthy();
    // sem serviço de permanência (consulta) segue a linha de sempre
    expect(screen.getByText(/Consulta · Luna/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Cancelar" }).length).toBe(5);
  });

  it("PET-143: na creche o portal destaca agendar, reservas, pets e vacinas e diário", async () => {
    render(
      <ToastProvider>
        <TutorArea />
      </ToastProvider>,
    );
    await screen.findByRole("heading", { name: "Agora" });
    expect(screen.getByRole("link", { name: /Pedir reserva/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Minhas reservas" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Novo agendamento/ })).toBeTruthy();
    const abas = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(abas.slice(0, 3)).toEqual([expect.stringMatching(/^Próximos/), "Pets e vacinas", "Fotos e vídeos"]);
  });
});

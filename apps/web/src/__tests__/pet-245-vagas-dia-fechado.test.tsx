import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/http";

const toast = vi.hoisted(() => vi.fn());
const api = vi.hoisted(() => ({
  closeDay: vi.fn(),
  reopenDay: vi.fn(),
  occupancy: vi.fn(),
  calendar: vi.fn(),
}));
const perm = vi.hoisted(() => ({ manage: true }));
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: unknown; href: string }) => <a href={href}>{children as never}</a>,
}));
vi.mock("@/lib/api", () => ({
  crecheApi: { closeDay: api.closeDay, reopenDay: api.reopenDay },
  capacityApi: { occupancy: api.occupancy },
  calendarApi: { list: api.calendar },
}));
vi.mock("@/lib/session", () => ({ useSession: () => ({ me: null, can: () => perm.manage }) }));

import { FecharDia } from "@/components/creche/FecharDia";
import { VagasDaSemana } from "@/components/creche/ReservasVagas";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
const confirmar = new ApiError(409, "CONFIRM_REQUIRED", "Esse dia tem 4 reservas.", { reservations: 4 });
const resposta = (o: object) => ({ day: "2026-12-30", reservations: 4, action: null, released: 0, emailed: [], whatsapp: [], ...o });

beforeAll(() => {
  const d = HTMLDialogElement.prototype as unknown as { showModal: () => void; close: () => void };
  d.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  d.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  perm.manage = true;
});

function abrir() {
  const fim = vi.fn();
  render(<FecharDia open day="2026-12-30" today="2026-12-28" onClose={vi.fn()} onDone={fim} />);
  return fim;
}

describe("PET-245 · fechar o dia com reservas", () => {
  it("mostra quantas reservas são e oferece Avisar tutores e Liberar vagas", async () => {
    api.closeDay.mockRejectedValueOnce(confirmar);
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
    expect(await screen.findByText("Esse dia tem 4 reservas")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Avisar tutores/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Liberar vagas/ })).toBeTruthy();
  });

  it("Avisar tutores mantém as reservas e lista quem ficou sem e-mail com o link do WhatsApp", async () => {
    api.closeDay.mockRejectedValueOnce(confirmar);
    const fim = abrir();
    fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
    const avisar = await screen.findByRole("button", { name: /Avisar tutores/ });
    api.closeDay.mockResolvedValueOnce(
      resposta({
        action: "avisar",
        emailed: [{ petName: "Luna", tutorName: "Ana" }],
        whatsapp: [{ petName: "Thor", tutorName: "Caio", link: "https://wa.me/5548999990000?text=oi" }],
      }),
    );
    fireEvent.click(avisar);
    expect(await screen.findByText(/As 4 reservas continuam/)).toBeTruthy();
    expect(api.closeDay).toHaveBeenLastCalledWith({ day: "2026-12-30", action: "avisar", confirm: false });
    const link = screen.getByRole("link", { name: "Avisar no WhatsApp" }) as HTMLAnchorElement;
    expect(link.href).toContain("https://wa.me/5548999990000");
    expect(fim).toHaveBeenCalled();
  });

  it("Liberar vagas pede confirmação antes de cancelar e só então envia confirm", async () => {
    api.closeDay.mockRejectedValueOnce(confirmar);
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
    fireEvent.click(await screen.findByRole("button", { name: /Liberar vagas/ }));
    expect(screen.getByText("Cancelar 4 reservas de 30/12?")).toBeTruthy();
    expect(api.closeDay).toHaveBeenCalledTimes(1);
    api.closeDay.mockResolvedValueOnce(resposta({ action: "liberar", released: 4 }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar 4 reservas e fechar" }));
    expect(await screen.findByText("4 reservas canceladas.")).toBeTruthy();
    expect(api.closeDay).toHaveBeenLastCalledWith({ day: "2026-12-30", action: "liberar", confirm: true });
  });
});

describe("PET-245 · dia fechado na tela de vagas", () => {
  const fechado = [{ id: "c1", kind: "sem_creche", startDay: "2026-12-30", endDay: null, title: "Dia sem creche", description: null }];
  const ocup = (day: string) => ({
    day,
    daycare: { used: 4, limit: 10 },
    boarding: { used: 0, limit: null },
    transport: { used: 0, limit: 6 },
    exception: null,
  });

  it("dono e gerente veem Reabrir e Fechar um dia; o dia fechado é marcado no resumo", async () => {
    api.occupancy.mockResolvedValue([ocup("2026-12-30")]);
    api.calendar.mockResolvedValue(fechado);
    api.reopenDay.mockResolvedValue({ day: "2026-12-30" });
    render(<VagasDaSemana today="2026-12-28" />);
    expect(await screen.findByText("Dia fechado")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Fechar um dia/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(api.reopenDay).toHaveBeenCalledWith("2026-12-30"));
  });

  it("atendente vê o dia fechado sem botão de fechar nem de reabrir", async () => {
    perm.manage = false;
    api.occupancy.mockResolvedValue([ocup("2026-12-30")]);
    api.calendar.mockResolvedValue(fechado);
    render(<VagasDaSemana today="2026-12-28" />);
    expect(await screen.findByText("Dia fechado")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reabrir" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Fechar um dia/ })).toBeNull();
  });

  it("a Agenda de vagas não repete a lista da semana", async () => {
    api.occupancy.mockResolvedValue([ocup("2026-12-30")]);
    api.calendar.mockResolvedValue([]);
    const { container } = render(<VagasDaSemana today="2026-12-28" semana={false} />);
    await screen.findByText("Dias fechados");
    expect(container.querySelector(".rv-dias")).toBeNull();
  });
});

describe("PET-245 · telas", () => {
  it("Limite da creche fica separado de Alterar limite, e Vagas por dia vira cartão no celular", () => {
    const v = src("components/creche/Vagas.tsx");
    expect(v).toContain('<span className="vg-limite-txt">');
    expect(v).toContain('className="cr-link vg-alterar"');
    const css = src("styles/creche.css");
    expect(css).toContain(".vp-ex { flex-direction: column;");
    expect(css).toContain(".vg-limite { flex: 1 1 100%; flex-direction: column;");
    expect(src("components/creche/VagasPorDia.tsx")).toContain("vp-ex-alterar");
  });

  it("Pôr outro pet na espera confirma o pet e o dia", () => {
    const v = src("components/creche/Vagas.tsx");
    expect(v).toContain("entrou na lista de espera de ${dm(day)}.");
    expect(v).toContain("entrou na lista de espera de ${dm(added.day)}.");
  });

  it("/app/vagas-por-dia mostra só os limites por dia; /app/vagas, só a semana", () => {
    expect(src("app/app/vagas-por-dia/page.tsx")).toContain('vista="dia"');
    expect(src("app/app/vagas/page.tsx")).not.toContain('vista="dia"');
    expect(src("components/creche/Reservas.tsx")).toMatch(/vista === "dia" \? \(\s*<VagasPorDia \/>/);
  });

  it("só dono e gerente veem Fechar e Reabrir o dia na tela da semana", () => {
    const v = src("components/creche/Vagas.tsx");
    expect(v.match(/can\("manageShop"\) && \(?current\.situation/g)).toHaveLength(2);
  });
});

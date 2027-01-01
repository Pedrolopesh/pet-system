import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/http";

const perm = vi.hoisted(() => ({ manage: true }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: { shop: { isDemo: false, businessTypes: ["creche"] } }, can: () => perm.manage }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: unknown; href: string }) => <a href={href}>{children as never}</a>,
}));
const api = vi.hoisted(() => ({
  closeDay: vi.fn(),
  reopenDay: vi.fn(),
  occupancy: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  crecheApi: { closeDay: api.closeDay, reopenDay: api.reopenDay },
  capacityApi: { occupancy: api.occupancy },
  calendarApi: { list: api.list, create: vi.fn(), remove: vi.fn() },
  noticesApi: { send: vi.fn() },
}));

import { CalendarioCreche } from "@/components/creche/Calendario";

const confirmar = new ApiError(409, "CONFIRM_REQUIRED", "Esse dia tem 8 reservas.", { reservations: 8 });
const resposta = (o: object) => ({ day: "2027-01-01", reservations: 8, action: null, released: 0, emailed: [], whatsapp: [], ...o });
const DIA = "2027-01-01";

beforeAll(() => {
  const d = HTMLDialogElement.prototype as unknown as { showModal: () => void; close: () => void };
  d.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  d.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  api.list.mockResolvedValue([]);
  api.occupancy.mockResolvedValue([
    {
      day: DIA,
      daycare: { used: 8, limit: 20 },
      boarding: { used: 0, limit: null },
      transport: { used: 0, limit: null },
    },
  ]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  perm.manage = true;
});

async function abrirDia() {
  render(<CalendarioCreche />);
  await waitFor(() => expect(api.list).toHaveBeenCalled());
  // a grade do mês de hoje pode não conter 01/01; o botão do cabeçalho pede o dia
  fireEvent.click(screen.getByRole("button", { name: "Fechar um dia" }));
  fireEvent.change(await screen.findByLabelText("Dia"), { target: { value: DIA } });
  fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
}

describe("PET-266 · Calendário fecha o dia como Vagas", () => {
  it("mostra as 8 reservas e as opções Avisar tutores e Liberar vagas, sem 'Fechar mesmo assim'", async () => {
    api.closeDay.mockRejectedValueOnce(confirmar);
    await abrirDia();
    expect(await screen.findByText("Esse dia tem 8 reservas")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Avisar tutores/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Liberar vagas/ })).toBeTruthy();
    expect(screen.queryByText(/Fechar mesmo assim/)).toBeNull();
  });

  it("Avisar tutores mantém as reservas e lista quem ficou sem e-mail com o link do WhatsApp", async () => {
    api.closeDay.mockRejectedValueOnce(confirmar).mockResolvedValueOnce(
      resposta({
        action: "avisar",
        emailed: [{ petName: "Rex", tutorName: "Ana" }],
        whatsapp: [{ petName: "Bidu", tutorName: "Caio", link: "https://wa.me/5511999990000" }],
      }),
    );
    await abrirDia();
    fireEvent.click(await screen.findByRole("button", { name: /Avisar tutores/ }));
    expect(await screen.findByText("As 8 reservas continuam.", { exact: false })).toBeTruthy();
    expect(api.closeDay).toHaveBeenLastCalledWith({ day: DIA, action: "avisar", confirm: false });
    expect(screen.getByText("Sem e-mail cadastrado")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Avisar no WhatsApp" }).getAttribute("href")).toBe("https://wa.me/5511999990000");
  });

  it("Liberar vagas pede confirmação e só então cancela; voltar não cancela nada", async () => {
    api.closeDay.mockRejectedValueOnce(confirmar).mockResolvedValueOnce(resposta({ action: "liberar", released: 8 }));
    await abrirDia();
    fireEvent.click(await screen.findByRole("button", { name: /Liberar vagas/ }));
    expect(await screen.findByText("Cancelar 8 reservas de 01/01?")).toBeTruthy();
    expect(api.closeDay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(api.closeDay).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole("button", { name: /Liberar vagas/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar 8 reservas e fechar" }));
    await waitFor(() => expect(api.closeDay).toHaveBeenLastCalledWith({ day: DIA, action: "liberar", confirm: true }));
    expect(await screen.findByText("8 reservas canceladas.")).toBeTruthy();
  });

  it("dono e gerente veem Fechar um dia; a atendente não vê botão de fechar", async () => {
    perm.manage = false;
    render(<CalendarioCreche />);
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Fechar um dia" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fechar este dia" })).toBeNull();
  });

  it("Fechar este dia, na gaveta do dia, abre o FecharDia com o dia já escolhido", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-10T15:00:00Z"));
    api.closeDay.mockRejectedValueOnce(confirmar);
    render(<CalendarioCreche />);
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    vi.useRealTimers();
    fireEvent.click(await screen.findByRole("button", { name: /^1Creche/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Fechar este dia" }));
    expect(screen.queryByLabelText("Dia")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fechar o dia" }));
    await waitFor(() => expect(api.closeDay).toHaveBeenCalledWith({ day: DIA, action: undefined, confirm: false }));
  });

  it("'Fechar mesmo assim' não aparece em nenhum código do app", () => {
    const raiz = join(__dirname, "..");
    const achados: string[] = [];
    const varre = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const p = join(dir, nome);
        if (statSync(p).isDirectory()) {
          if (nome !== "__tests__") varre(p);
        } else if (/\.(tsx?|css)$/.test(nome) && readFileSync(p, "utf8").includes("Fechar mesmo assim")) achados.push(p);
      }
    };
    varre(raiz);
    expect(achados).toEqual([]);
  });
});

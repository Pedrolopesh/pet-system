import type { Shop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateTransport = vi.fn(async (_body: unknown) => undefined);
vi.mock("@/lib/api", () => ({
  accountApi: { updateTransport: (...args: unknown[]) => updateTransport(...(args as [unknown])) },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

import { TransportSettingsCard } from "@/components/app/TransportSettingsCard";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const shop = {
  id: "s1",
  name: "CTD",
  isDemo: false,
  businessTypes: ["creche"],
  plan: "teste",
  trialEndsAt: null,
  opensAt: "08:00",
  closesAt: "19:00",
  slug: "ctd",
  bookingEnabled: false,
  bookingNoticeHours: 2,
  cancelNoticeHours: 4,
  bookingWindowDays: 30,
  transportPickupStart: "07:00",
  transportPickupEnd: "08:00",
  transportReturnStart: "15:00",
  transportReturnEnd: "17:00",
  transportMinutesPerStop: 8,
  transportWarnStops: 2,
  transportLateMinutes: 15,
  transportOrderRoles: ["dono", "gerente", "motorista"],
  transportEmailWithoutPush: true,
  transportGoEarly: true,
  logoUrl: null,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
} as unknown as Shop;

afterEach(() => {
  cleanup();
  updateTransport.mockClear();
});

describe("PET-192 transporte nas configurações", () => {
  it("abre com os 7 campos já preenchidos com os padrões", () => {
    render(<TransportSettingsCard shop={shop} canEdit onSaved={async () => undefined} />);
    expect((screen.getByLabelText("Busca começa às") as HTMLInputElement).value).toBe("07:00");
    expect((screen.getByLabelText("Busca termina às") as HTMLInputElement).value).toBe("08:00");
    expect((screen.getByLabelText("Entrega começa às") as HTMLInputElement).value).toBe("15:00");
    expect((screen.getByLabelText("Entrega termina às") as HTMLInputElement).value).toBe("17:00");
    expect((screen.getByLabelText("Minutos por parada") as HTMLInputElement).value).toBe("8");
    expect((screen.getByLabelText("Aviso quando faltarem paradas") as HTMLInputElement).value).toBe("2");
    expect((screen.getByLabelText("Atraso de aviso (minutos)") as HTMLInputElement).value).toBe("15");
    expect(screen.getByRole("checkbox", { name: "Sem push, mandar por e-mail" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Dono/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Motorista/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("cancelar no painel não grava e confirmar grava uma vez", async () => {
    render(<TransportSettingsCard shop={shop} canEdit onSaved={async () => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog", { name: "Confira antes de salvar" });
    expect(dialog.textContent).toContain("07:00–08:00");
    expect(dialog.textContent).toContain("15:00–17:00");
    expect(dialog.textContent).toContain("8 min");
    expect(dialog.textContent).toContain("Dono, Gerente, Motorista");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(updateTransport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(updateTransport).toHaveBeenCalledTimes(1));
    expect(updateTransport).toHaveBeenCalledWith({
      pickupStart: "07:00",
      pickupEnd: "08:00",
      returnStart: "15:00",
      returnEnd: "17:00",
      minutesPerStop: 8,
      warnStops: 2,
      lateMinutes: 15,
      orderRoles: ["dono", "gerente", "motorista"],
      emailWithoutPush: true,
      goEarly: true,
    });
  });

  it("o painel mostra só o que mudou, com o valor de antes e o de depois", async () => {
    render(<TransportSettingsCard shop={shop} canEdit onSaved={async () => undefined} />);
    fireEvent.change(screen.getByLabelText("Minutos por parada"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog", { name: "Confira antes de salvar" });
    expect(dialog.textContent).toContain("Você mudou 1 de 8 respostas");
    const card = screen.getByLabelText("Mudou: Minutos por parada");
    expect(card.textContent).toContain("8 min");
    expect(card.textContent).toContain("10 min");
  });

  it("sem mudança o painel diz que nada mudou", async () => {
    render(<TransportSettingsCard shop={shop} canEdit onSaved={async () => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog", { name: "Confira antes de salvar" });
    expect(dialog.textContent).toContain("Você não mudou nada");
  });

  it("janela invertida avisa e não abre o painel", () => {
    render(<TransportSettingsCard shop={shop} canEdit onSaved={async () => undefined} />);
    fireEvent.change(screen.getByLabelText("Busca termina às"), { target: { value: "06:00" } });
    expect(screen.getByText("O fim da busca precisa ser depois do início.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Confira antes de salvar" })).toBeNull();
  });

  it("se o confirmar falhar, o erro aparece dentro do painel aberto", async () => {
    updateTransport.mockRejectedValueOnce(new Error("rede caiu"));
    render(<TransportSettingsCard shop={shop} canEdit onSaved={async () => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    const dialog = await screen.findByRole("dialog", { name: "Confira antes de salvar" });
    expect(dialog.textContent).toContain("Algo deu errado. Tente de novo.");
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeTruthy();
  });

  it("sem permissão os campos ficam desabilitados", () => {
    render(<TransportSettingsCard shop={shop} canEdit={false} onSaved={async () => undefined} />);
    expect((screen.getByLabelText("Busca começa às") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });
});

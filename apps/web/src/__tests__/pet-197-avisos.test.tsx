import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tutor = vi.hoisted(() => ({ pushKey: vi.fn(), pushSubscribe: vi.fn() }));
vi.mock("@/lib/tutor", () => ({ tutorApi: tutor }));

import { AtivarAvisos } from "@/components/portal/AtivarAvisos";

const assinatura = { endpoint: "https://push.example.test/abc", keys: { p256dh: "p", auth: "a" } };
const pushManager = { getSubscription: vi.fn(), subscribe: vi.fn() };

function navegador(permission: NotificationPermission, resposta: NotificationPermission = permission) {
  const requestPermission = vi.fn().mockResolvedValue(resposta);
  vi.stubGlobal("Notification", { permission, requestPermission });
  vi.stubGlobal("PushManager", function PushManager() {});
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: vi.fn().mockResolvedValue({ pushManager }), ready: Promise.resolve({ pushManager }) },
  });
  return requestPermission;
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  localStorage.clear();
  pushManager.getSubscription.mockResolvedValue(null);
  pushManager.subscribe.mockResolvedValue({ toJSON: () => assinatura });
  tutor.pushKey.mockResolvedValue({ publicKey: "BAAA" });
  tutor.pushSubscribe.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("PET-197 ativar avisos", () => {
  it("abre a folha, pede a permissão e grava a inscrição", async () => {
    const pedir = navegador("default", "granted");
    render(<AtivarAvisos slug="ctd" petName="Luna" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ativar avisos", hidden: true }));
    await waitFor(() => expect(tutor.pushSubscribe).toHaveBeenCalledWith("ctd", assinatura));
    expect(pedir).toHaveBeenCalled();
    expect(await screen.findByText(/Avisos do carro ativados/)).toBeTruthy();
  });

  it("permissão negada: mostra que os avisos vão por e-mail e não inscreve", async () => {
    navegador("default", "denied");
    render(<AtivarAvisos slug="ctd" petName="Luna" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ativar avisos", hidden: true }));
    expect(await screen.findByText(/os avisos do carro vão para o seu e-mail/)).toBeTruthy();
    expect(tutor.pushSubscribe).not.toHaveBeenCalled();
  });

  it("depois de 'Agora não' a folha não abre sozinha", async () => {
    navegador("default");
    const primeira = render(<AtivarAvisos slug="ctd" petName="Luna" />);
    fireEvent.click(await screen.findByRole("button", { name: "Agora não, mandar por e-mail", hidden: true }));
    primeira.unmount();
    render(<AtivarAvisos slug="ctd" petName="Luna" />);
    expect(await screen.findByRole("button", { name: "Ativar avisos do carro" })).toBeTruthy();
    expect(screen.queryByText("Quer saber quando o carro estiver chegando?")).toBeNull();
  });

  it("instalação sem chave de push: não convida", async () => {
    navegador("default");
    tutor.pushKey.mockRejectedValue(new Error("Push desligado nesta instalação"));
    const { container } = render(<AtivarAvisos slug="ctd" petName="Luna" />);
    await waitFor(() => expect(tutor.pushKey).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("iPhone sem o app instalado: mostra os três passos", async () => {
    navegador("default");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone) Safari");
    render(<AtivarAvisos slug="ctd" petName="Luna" />);
    expect(await screen.findByText("Escolha Adicionar à Tela de Início")).toBeTruthy();
  });
});

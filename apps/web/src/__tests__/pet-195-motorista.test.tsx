import type { DriverInvite } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invite = (code: string): DriverInvite => ({
  driverId: "d1",
  name: "Wesley Pinto",
  phoneMasked: "*******4321",
  phone: "11987654321",
  code,
  expiresAt: "2026-12-31T12:10:00.000Z",
  expiresInSeconds: 600,
});

const api = vi.hoisted(() => ({
  list: vi.fn(),
  invite: vi.fn(),
  reissue: vi.fn(),
}));
const motorista = vi.hoisted(() => ({ verify: vi.fn(), today: vi.fn() }));

let canManage = true;
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { id: "u1", name: "Marina", role: "dono" }, shop: { id: "s1", name: "CTD - Centro de Treinamento Canino", slug: "ctd", isDemo: false, businessTypes: ["creche"] } },
    can: () => canManage,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  employeesApi: { list: vi.fn(async () => []) },
  driversApi: api,
}));
vi.mock("@/lib/loja", () => ({ useLoja: () => ({ slug: "ctd" }) }));
vi.mock("@/lib/tutor", () => ({
  publicApi: { shop: vi.fn(async () => ({ name: "CTD - Centro de Treinamento Canino", businessTypes: ["creche"], logoUrl: null })) },
}));
vi.mock("@/lib/brand", () => ({ useBrandTheme: () => undefined }));
vi.mock("@/lib/motorista", async (orig) => ({
  ...(await orig<typeof import("@/lib/motorista")>()),
  driverApi: motorista,
}));

import EquipePage from "@/app/app/equipe/page";
import { MotoristaEntrar } from "@/components/motorista/MotoristaEntrar";
import { driverEntryUrl, driverWhatsappUrl, phoneForDisplay } from "@/lib/motorista";

beforeEach(() => {
  // O jsdom não traz o <dialog> modal: o polyfill só marca o atributo `open`.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  canManage = true;
  api.list.mockResolvedValue([
    { id: "d1", name: "Wesley Pinto", phoneMasked: "*******4321", state: "convite_enviado" },
    { id: "d2", name: "Jorge Almeida", phoneMasked: "*******1111", state: "ativo" },
  ]);
  api.invite.mockResolvedValue(invite("482915"));
  api.reissue.mockResolvedValue(invite("111222"));
  localStorage.clear();
  window.location.hash = "#t=11987654321&n=Wesley%20Pinto";
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PET-195 Equipe: convidar motorista (tela 13)", () => {
  it("o dono vê os motoristas com estado e telefone mascarado", async () => {
    render(<EquipePage />);
    expect(await screen.findByText("Wesley Pinto")).toBeTruthy();
    expect(screen.getByText("Convite enviado")).toBeTruthy();
    expect(screen.getByText("Ativo")).toBeTruthy();
    expect(screen.getAllByText("Motorista").length).toBeGreaterThan(0);
    expect(screen.queryByText("11987654321")).toBeNull();
  });

  it("quem não é dono não vê o convite nem a lista", async () => {
    canManage = false;
    render(<EquipePage />);
    await screen.findByText("Equipe");
    expect(screen.queryByRole("button", { name: "Convidar" })).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
  });

  it("o painel mostra o que o motorista vê, gera o código e o link do WhatsApp", async () => {
    render(<EquipePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Convidar" }));
    fireEvent.click(screen.getByRole("button", { name: /Entra com um código pelo WhatsApp/ }));
    expect(await screen.findByText("O motorista vê")).toBeTruthy();
    expect(screen.getByText(/Não vê preços, financeiro, fichas nem telefones dos tutores/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Wesley Pinto" } });
    fireEvent.change(screen.getByLabelText(/Celular com DDD/), { target: { value: "(11) 98765-4321" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    await waitFor(() => expect(api.invite).toHaveBeenCalledWith({ name: "Wesley Pinto", phone: "11987654321" }));
    const link = (await screen.findByRole("link", { name: /Mandar pelo WhatsApp/ })) as HTMLAnchorElement;
    const text = decodeURIComponent(link.href.split("text=")[1] ?? "");
    expect(link.href).toContain("https://wa.me/5511987654321");
    expect(text).toContain("482915");
    expect(text).toContain("/motorista/?loja=ctd#");
    expect(screen.getByText(/Vale por 10 minutos/)).toBeTruthy();
  });

  it("celular inválido mostra o erro junto do campo e não envia", async () => {
    render(<EquipePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Convidar" }));
    fireEvent.click(screen.getByRole("button", { name: /Entra com um código pelo WhatsApp/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText(/Celular com DDD/), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect((await screen.findByRole("alert")).textContent).toContain("10 ou 11 números");
    expect(api.invite).not.toHaveBeenCalled();
  });

  it("um só botão Convidar no topo; sem motoristas o cartão vazio tem o convite", async () => {
    api.list.mockResolvedValue([]);
    render(<EquipePage />);
    expect(await screen.findByText("Nenhum motorista ainda")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Convidar" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Convidar motorista" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Convidar" }));
    expect(screen.getByText("Convidar para o sistema")).toBeTruthy();
  });

  it("erro ao carregar avisa no próprio bloco e oferece Tentar de novo", async () => {
    api.list.mockRejectedValueOnce(new Error("x"));
    render(<EquipePage />);
    expect(await screen.findByText("Não deu para carregar os motoristas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Wesley Pinto")).toBeTruthy();
  });

  it("Mandar um código novo gera outro código", async () => {
    render(<EquipePage />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Mandar um código novo" }))[0]!);
    await waitFor(() => expect(api.reissue).toHaveBeenCalledWith("d1"));
    expect(await screen.findByLabelText("Código 1 1 1 2 2 2")).toBeTruthy();
  });
});

describe("PET-195 motorista: entrar com código (tela 05)", () => {
  const fill = (code: string) =>
    code.split("").forEach((d, i) => fireEvent.change(screen.getByLabelText(`Número ${i + 1} de 6`), { target: { value: d } }));

  it("mostra o telefone mascarado, o campo de 6 números e o aviso de primeiro acesso", async () => {
    render(<MotoristaEntrar />);
    expect(await screen.findByText("Entrar como motorista")).toBeTruthy();
    expect(screen.getByText(/código de 6 números que chegou no WhatsApp \(11\) 9····-4321/)).toBeTruthy();
    expect(screen.queryByText(/98765/)).toBeNull();
    expect(screen.getByText("Primeiro acesso")).toBeTruthy();
    expect(screen.getAllByLabelText(/Número \d de 6/)).toHaveLength(6);
  });

  it("código certo entra e mostra 'sem rota hoje'", async () => {
    motorista.verify.mockResolvedValue({ token: "tk", expiresIn: 1, name: "Wesley Pinto" });
    const empty = { day: "2026-12-31", leg: "ida", suggested: true, departedAt: null, settings: {}, stops: [] };
    motorista.today.mockResolvedValue({ day: "2026-12-31", driverName: "Wesley Pinto", goEarly: true, ida: empty, volta: { ...empty, leg: "volta" } });
    render(<MotoristaEntrar />);
    await screen.findByText("Entrar como motorista");
    fill("482915");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Sem rota hoje")).toBeTruthy();
    expect(motorista.verify).toHaveBeenCalledWith("ctd", "11987654321", "482915");
    expect(localStorage.getItem("petsystem.driver.ctd")).toBe("tk");
  });

  it("código errado ou vencido mostra o estado de erro e 'Mandar um código novo'", async () => {
    motorista.verify.mockRejectedValue(new Error("INVALID_CODE"));
    render(<MotoristaEntrar />);
    await screen.findByText("Entrar como motorista");
    fill("482951");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Código errado ou vencido")).toBeTruthy();
    expect(screen.getByText(/vale por 10 minutos e só uma vez/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mandar um código novo" }));
    expect(screen.getByRole("status").textContent).toContain("A creche gera o código novo");
  });
});

describe("PET-195 helpers de link", () => {
  it("mascara o telefone deixando só os 4 últimos dígitos", () => {
    expect(phoneForDisplay("11987654321")).toBe("(11) 9····-4321");
    expect(phoneForDisplay("1134567890")).toBe("(11) 3····-7890");
  });

  it("telefone e nome vão no fragmento, que não chega ao servidor", () => {
    const url = driverEntryUrl("https://app.exemplo.com", "ctd", "11987654321", "Wesley");
    expect(url.split("#")[0]).toBe("https://app.exemplo.com/motorista/?loja=ctd");
    expect(driverWhatsappUrl("CTD", "Wesley Pinto", "11987654321", "123456", url)).toContain("wa.me/5511987654321");
  });
});

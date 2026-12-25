import type { PublicShop } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let query = "";
let me: unknown = null;
const start = vi.fn();
const logout = vi.fn();
const shopFor = vi.fn(async (slug: string): Promise<PublicShop> => {
  if (slug !== "ctd") throw new Error("nao existe");
  return {
    name: "CTD Creche",
    slug: "ctd",
    businessTypes: ["creche"],
    brandColor: "#2563eb",
    logoUrl: null,
    coverUrl: null,
    isDemo: false,
    cancelNoticeHours: 2,
    bookingWindowDays: 7,
    services: [],
  } as unknown as PublicShop;
});
const login = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me, start, logout, restore: vi.fn(async () => false) }),
}));
vi.mock("@/lib/api", () => ({
  authApi: { login: (...a: unknown[]) => login(...a), signup: vi.fn(), demo: vi.fn(), requestCode: vi.fn(), verifyCode: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/tutor", () => ({
  publicApi: { shop: (s: string) => shopFor(s), slots: vi.fn(), requestCode: vi.fn(), verify: vi.fn(), demo: vi.fn() },
  tutorApi: { me: vi.fn(), book: vi.fn() },
  tutorToken: { get: () => null, set: vi.fn(), clear: vi.fn() },
  lastShop: { get: () => null, set: vi.fn() },
}));

import AgendarPage from "@/app/agendar/page";
import EntrarPage from "@/app/entrar/page";
import { DEMO_SLUG, enderecoDoCaminho } from "@/lib/loja";

const at = (path: string, search = "") => {
  window.history.pushState({}, "", path + search);
  query = search.replace(/^\?/, "");
};
const hrefs = () => screen.getAllByRole("link").map((l) => (l.getAttribute("href") ?? "").replace(/\/(?=\?|$)/, ""));
const root = () => document.documentElement.style;

beforeEach(() => {
  shopFor.mockClear();
  start.mockClear();
  login.mockReset();
});
afterEach(() => {
  cleanup();
  me = null;
  document.documentElement.removeAttribute("style");
  at("/");
});

describe("PET-123: loja pelo caminho", () => {
  it("lê /<loja>/<página>, em minúsculas, e ignora o que não é endereço de loja", () => {
    expect(enderecoDoCaminho("/ctd/entrar/")).toEqual({ prefixo: "ctd", padrao: false, invalido: false });
    expect(enderecoDoCaminho("/CTD/Portal/reservas/").prefixo).toBe("ctd");
    expect(enderecoDoCaminho("/default/entrar/")).toEqual({ prefixo: "default", padrao: true, invalido: false });
    expect(enderecoDoCaminho("/ab/entrar/").invalido).toBe(true);
    for (const p of ["/entrar/", "/app/entrar/", "/api/agendar/", "/portal/reservas/", "/_next/entrar/", "/ctd/outra/", "/"])
      expect(enderecoDoCaminho(p).prefixo).toBe("");
  });
});

describe("PET-123: /<loja>/entrar", () => {
  it("/ctd/entrar mostra a marca da CTD", async () => {
    at("/ctd/entrar/");
    render(<EntrarPage />);
    expect(await screen.findByText("CTD Creche")).toBeTruthy();
    await waitFor(() => expect(root().getPropertyValue("--brand")).toBe("#2563eb"));
    expect(shopFor).toHaveBeenCalledWith("ctd");
    expect(screen.queryByRole("button", { name: /loja de demonstração/ })).toBeNull();
  });

  it("maiúsculas no caminho valem como minúsculas", async () => {
    at("/CTD/entrar/");
    render(<EntrarPage />);
    expect(await screen.findByText("CTD Creche")).toBeTruthy();
    expect(shopFor).toHaveBeenCalledWith("ctd");
  });

  it("/default/entrar abre o visual padrão com a loja de demonstração, sem buscar loja", async () => {
    at("/default/entrar/");
    render(<EntrarPage />);
    expect(await screen.findByRole("button", { name: /loja de demonstração/ })).toBeTruthy();
    expect(root().getPropertyValue("--brand")).toBe("#0b6570");
    expect(shopFor).not.toHaveBeenCalled();
  });

  it.each([["/naoexiste/entrar/"], ["/ab/entrar/"]])("%s: avisa sem quebrar e sem formulário", async (path) => {
    at(path);
    render(<EntrarPage />);
    expect(await screen.findByRole("heading", { name: "Endereço não encontrado" })).toBeTruthy();
    expect(screen.queryByLabelText("Senha")).toBeNull();
    expect(screen.getByRole("link", { name: /entrada do Pet System/ }).getAttribute("href")).toBe("/entrar/");
  });

  it("nome reservado no caminho não vira loja: a entrada normal continua valendo", () => {
    at("/app/entrar/");
    render(<EntrarPage />);
    expect(screen.getByRole("heading", { name: "Entrar no Pet System" })).toBeTruthy();
    expect(shopFor).not.toHaveBeenCalled();
  });

  it("conta de outra creche não entra pelo endereço da CTD", async () => {
    at("/ctd/entrar/");
    login.mockResolvedValue({ accessToken: "a", refreshToken: "r", user: {}, shop: { slug: "outra" } });
    render(<EntrarPage />);
    await screen.findByText("CTD Creche");
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "a@b.com" } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "senha-forte" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("não é desta creche");
    expect(start).not.toHaveBeenCalled();
  });

  it("conta da própria creche entra", async () => {
    at("/ctd/entrar/");
    login.mockResolvedValue({ accessToken: "a", refreshToken: "r", user: {}, shop: { slug: "ctd" } });
    render(<EntrarPage />);
    await screen.findByText("CTD Creche");
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "a@b.com" } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "senha-forte" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(start).toHaveBeenCalled());
  });

  it("já logado em outra loja: mostra o aviso e deixa sair", async () => {
    at("/ctd/entrar/");
    me = { user: {}, shop: { slug: "outra" } };
    render(<EntrarPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sair e entrar nesta creche" }));
    expect(logout).toHaveBeenCalled();
  });
});

describe("PET-123: agendar e portal", () => {
  it("/ctd/agendar lê a loja do caminho e mantém o prefixo nos links", async () => {
    at("/ctd/agendar/");
    render(<AgendarPage />);
    await screen.findByText("CTD Creche");
    expect(shopFor).toHaveBeenCalledWith("ctd");
    expect(hrefs()).toContain("/ctd/portal");
    expect(hrefs()).toContain("/ctd/agendar");
  });

  it("/default/agendar abre a loja de demonstração", async () => {
    at("/default/agendar/");
    render(<AgendarPage />);
    await waitFor(() => expect(shopFor).toHaveBeenCalledWith(DEMO_SLUG));
  });

  it("o link antigo com ?loja= continua funcionando e mantém o estilo antigo", async () => {
    at("/agendar/", "?loja=ctd");
    render(<AgendarPage />);
    await screen.findByText("CTD Creche");
    expect(shopFor).toHaveBeenCalledWith("ctd");
    expect(hrefs()).toContain("/portal?loja=ctd");
  });

  it("loja inexistente mostra aviso na própria página", async () => {
    at("/naoexiste/agendar/");
    render(<AgendarPage />);
    expect(await screen.findByText("Agendamento indisponível")).toBeTruthy();
  });
});

describe("PET-123: iniciais e nome da creche no portal", () => {
  it("ignora a pontuação solta do nome", async () => {
    const { initials } = await import("@/lib/format");
    expect(initials("ABC - Centro de Treinamento")).toBe("AC");
    expect(initials("Patas e Cia")).toBe("PE");
    expect(initials("Creche")).toBe("C");
  });

  it("o nome comprido aparece inteiro no topo do portal e as iniciais saem certas", async () => {
    shopFor.mockResolvedValueOnce({
      name: "ABC - Centro de Treinamento",
      slug: "abc",
      businessTypes: ["creche"],
      logoUrl: "/falha.png",
      isDemo: false,
      cancelNoticeHours: 2,
      bookingWindowDays: 7,
      services: [],
    } as unknown as PublicShop);
    at("/abc/agendar/");
    const { container } = render(<AgendarPage />);
    const nome = await waitFor(() => {
      const el = container.querySelector(".portal-name strong");
      if (!el) throw new Error("sem nome");
      return el;
    });
    expect(nome.textContent).toBe("ABC - Centro de Treinamento");
    fireEvent.error(container.querySelector("img.portal-logo")!);
    expect(container.querySelector(".portal-mark")?.textContent).toBe("AC");
  });
});

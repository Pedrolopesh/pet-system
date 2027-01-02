import type { PublicShop, PublicShopEntry } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let query = "";
let me: unknown = null;
const start = vi.fn();
const logout = vi.fn();
const shopFor = vi.fn(async (slug: string): Promise<PublicShop> => {
  if (slug !== "ctd") throw new ApiError(404, "NOT_FOUND", "nao existe");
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
const entryFor = vi.fn(async (slug: string) => {
  if (slug !== "ctd") throw new ApiError(404, "NOT_FOUND", "x");
  // Independe do agendamento: vale mesmo quando shopFor (rota de agendamento) responde 404.
  return { name: "CTD Creche", slug: "ctd", businessTypes: ["creche"], brandColor: "#2563eb", logoUrl: null, coverUrl: null, brandBarColor: null, brandAccentColor: null } as PublicShopEntry;
});
const login = vi.fn();
let ultimaLoja = "";

vi.mock("@/lib/http", async (orig) => ({ ...(await orig<typeof import("@/lib/http")>()) }));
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
  publicApi: { entry: (s: string) => entryFor(s), shop: (s: string) => shopFor(s), slots: vi.fn(), requestCode: vi.fn(), verify: vi.fn(), demo: vi.fn() },
  tutorApi: { me: vi.fn(), book: vi.fn() },
  tutorToken: { get: () => null, set: vi.fn(), clear: vi.fn() },
  lastShop: { get: () => ultimaLoja, set: vi.fn() },
}));

import AgendarPage from "@/app/agendar/page";
import PortalPage from "@/app/portal/page";
import ReservasPage from "@/app/portal/reservas/page";
import { ApiError } from "@/lib/http";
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
  entryFor.mockClear();
  ultimaLoja = "";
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
    expect(await screen.findByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
    await waitFor(() => expect(root().getPropertyValue("--brand")).toBe("#2563eb"));
    expect(entryFor).toHaveBeenCalledWith("ctd");
    expect(screen.getByRole("button", { name: /creche de demonstração/ })).toBeTruthy();
    expect(screen.getByText("Quer ver o sistema com dados de exemplo?")).toBeTruthy();
  });

  it("maiúsculas no caminho valem como minúsculas", async () => {
    at("/CTD/entrar/");
    render(<EntrarPage />);
    expect(await screen.findByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
    expect(entryFor).toHaveBeenCalledWith("ctd");
  });

  it("/default/entrar abre o visual padrão com a loja de demonstração, sem buscar loja", async () => {
    at("/default/entrar/");
    render(<EntrarPage />);
    expect(await screen.findByRole("button", { name: /creche de demonstração/ })).toBeTruthy();
    expect(root().getPropertyValue("--brand")).toBe("#0b6570");
    expect(entryFor).not.toHaveBeenCalled();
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
    expect(screen.getByRole("heading", { name: "Entrar" })).toBeTruthy();
    expect(entryFor).not.toHaveBeenCalled();
  });

  it("conta de outra creche não entra pelo endereço da CTD", async () => {
    at("/ctd/entrar/");
    login.mockResolvedValue({ accessToken: "a", refreshToken: "r", user: {}, shop: { slug: "outra" } });
    render(<EntrarPage />);
    await screen.findByRole("heading", { name: "Entrar em CTD Creche" });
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
    await screen.findByRole("heading", { name: "Entrar em CTD Creche" });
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

describe("PET-123: revisão de experiência da entrada", () => {
  it("/ctd/entrar troca título e logo pelos da creche e deixa o Pet System no rodapé", async () => {
    at("/ctd/entrar/");
    const { container } = render(<EntrarPage />);
    expect(await screen.findByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
    // Nome no lado escuro e no topo do celular, ambos com o logo da creche.
    expect(container.querySelectorAll(".auth-marca").length).toBe(2);
    expect(container.querySelectorAll(".auth-marca img").length).toBe(0);
    expect(container.querySelectorAll(".auth-marca .auth-marca-mark").length).toBe(2);
    expect(container.querySelector(".auth-side .logo")).toBeNull();
    expect(container.querySelector(".mobile-logo .logo")).toBeNull();
    // PET-282: só os retratos decorativos ficam fora da acessibilidade; a marca da coluna lateral não.
    expect(container.querySelector(".auth-side")!.hasAttribute("aria-hidden")).toBe(false);
    expect(container.querySelector(".auth-side .auth-marca-mark")!.hasAttribute("aria-hidden")).toBe(false);
    expect(container.querySelector(".auth-pets")!.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("link", { name: "Feito com Pet System" }).getAttribute("href")).toBe("/");
  });

  it("sem endereço de creche o logo do Pet System continua, em versão clara no celular", () => {
    at("/entrar/");
    const { container } = render(<EntrarPage />);
    expect(container.querySelector(".mobile-logo .logo")).not.toBeNull();
    expect(container.querySelector(".mobile-logo .logo.light")).toBeNull();
    expect(container.querySelector(".auth-side .logo.light")).not.toBeNull();
    expect(screen.queryByRole("link", { name: "Feito com Pet System" })).toBeNull();
  });

  it("o botão da demonstração fala em creche e não tem ícone girando", () => {
    at("/entrar/");
    render(<EntrarPage />);
    const botao = screen.getByRole("button", { name: "Entrar na creche de demonstração" });
    expect(botao.querySelector("svg")).toBeNull();
  });

  it("servidor sem a leitura de entrada (404) cai na leitura do agendamento", async () => {
    at("/ctd/entrar/");
    entryFor.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "rota"));
    render(<EntrarPage />);
    expect(await screen.findByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
    expect(shopFor).toHaveBeenCalledWith("ctd");
  });
});

describe("PET-123: correções da revisão", () => {
  it("creche com agendamento online desligado abre a entrada (a marca vem da leitura de entrada)", async () => {
    at("/ctd/entrar/");
    shopFor.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "agendamento desligado"));
    render(<EntrarPage />);
    expect(await screen.findByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    expect(entryFor).toHaveBeenCalledWith("ctd");
  });

  it("falha de rede não vira \"endereço não encontrado\": avisa e deixa tentar de novo", async () => {
    at("/ctd/entrar/");
    entryFor.mockRejectedValueOnce(new ApiError(0, "NETWORK", "sem rede"));
    render(<EntrarPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Não conseguimos falar com o servidor");
    expect(screen.queryByRole("heading", { name: "Endereço não encontrado" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
  });

  it("erro 500 também pede nova tentativa", async () => {
    at("/ctd/entrar/");
    entryFor.mockRejectedValueOnce(new ApiError(500, "INTERNAL", "erro"));
    render(<EntrarPage />);
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("no endereço da creche não há \"Criar conta\", nem com ?criar, e signup nunca é chamado", async () => {
    const { authApi } = await import("@/lib/api");
    at("/ctd/entrar/", "?criar=1");
    render(<EntrarPage />);
    await screen.findByRole("heading", { name: "Entrar em CTD Creche" });
    expect(screen.queryByRole("tab", { name: "Criar conta" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Entrar em CTD Creche" })).toBeTruthy();
    expect(authApi.signup).not.toHaveBeenCalled();
  });

  it("na entrada comum, ?criar continua abrindo o cadastro", () => {
    at("/entrar/", "?criar=1");
    render(<EntrarPage />);
    expect(screen.getByRole("heading", { name: "Criar minha conta" })).toBeTruthy();
  });

  it("/ab/portal com loja guardada no aparelho mostra o aviso, não a loja guardada", async () => {
    ultimaLoja = "ctd";
    at("/ab/portal/");
    render(<PortalPage />);
    expect(await screen.findByText("Endereço não encontrado")).toBeTruthy();
    expect(shopFor).not.toHaveBeenCalled();
  });

  it("/ab/agendar também mostra o aviso de endereço", async () => {
    at("/ab/agendar/");
    render(<AgendarPage />);
    expect(await screen.findByText("Endereço não encontrado")).toBeTruthy();
  });

  it("/naoexiste/portal/reservas mostra aviso em vez de ficar carregando", async () => {
    at("/naoexiste/portal/reservas/");
    render(<ReservasPage />);
    expect(await screen.findByText("Reservas indisponíveis")).toBeTruthy();
  });
});

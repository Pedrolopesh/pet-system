import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/app/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ replace: vi.fn() }) }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { InstallSheet, IOS_PASSOS, telaDeUso } from "@/components/InstallSheet";
import { destinoDoIcone } from "@/app/inicio/Abrir";
import { manifestoDaArea, portalPath } from "@/lib/manifesto";
import { Abrir } from "@/app/inicio/Abrir";
import { dispensado, DISMISS_DAYS, plataforma } from "@/lib/install";

const UA = window.navigator.userAgent;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile";
const setUa = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
let standalone = false;

beforeEach(() => {
  pathname = "/app/";
  window.matchMedia = (q: string) => ({ matches: standalone && q.includes("standalone") }) as MediaQueryList;
});
afterEach(() => {
  standalone = false;
  localStorage.clear();
  setUa(UA);
  cleanup();
});

function promptEvent(outcome: "accepted" | "dismissed" = "accepted") {
  const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  e.prompt = vi.fn(() => Promise.resolve());
  e.userChoice = Promise.resolve({ outcome });
  return e;
}

describe("regras puras", () => {
  it("reconhece a plataforma", () => {
    expect(plataforma(IPHONE)).toBe("ios");
    expect(plataforma(ANDROID)).toBe("android");
    expect(plataforma("Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari", true)).toBe("ios");
    expect(plataforma("Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome", false)).toBe("outra");
  });
  it("o aviso não volta por 14 dias", () => {
    const now = Date.now();
    expect(DISMISS_DAYS).toBe(14);
    expect(dispensado(now, String(now - 13 * 86_400_000))).toBe(true);
    expect(dispensado(now, String(now - 15 * 86_400_000))).toBe(false);
    expect(dispensado(now, null)).toBe(false);
  });
  it("só as telas de uso mostram o aviso", () => {
    for (const p of ["/app/", "/app/agenda/", "/portal/", "/ctd/portal/"]) expect(telaDeUso(p)).toBe(true);
    for (const p of ["/", "/entrar/", "/precos/", "/ctd/entrar/"]) expect(telaDeUso(p)).toBe(false);
  });
  it("a entrada genérica: login de equipe vence a última área; sem nada, a pessoa escolhe", () => {
    expect(destinoDoIcone("app", false)).toBe("/app/");
    expect(destinoDoIcone("portal", true)).toBe("/app/");
    expect(destinoDoIcone(null, true)).toBe("/app/");
    expect(destinoDoIcone("portal", false)).toBe("/portal/");
    expect(destinoDoIcone(null, false)).toBeNull();
  });
  it("manifest por área leva a área e a creche no endereço de abertura", () => {
    expect(manifestoDaArea("https://x.app", "app").start_url).toBe("https://x.app/app/");
    expect(manifestoDaArea("https://x.app", "portal", portalPath("ctd", "")).start_url).toBe("https://x.app/ctd/portal/");
    expect(manifestoDaArea("https://x.app", "portal", portalPath("", "ctd")).start_url).toBe("https://x.app/portal/?loja=ctd");
    expect(manifestoDaArea("https://x.app", "portal").display).toBe("standalone");
  });
});

describe("folha de instalação", () => {
  it("no iPhone mostra o convite e o botão Instalar abre o passo a passo", () => {
    setUa(IPHONE);
    render(<InstallSheet />);
    expect(screen.getByText(/abre como um aplicativo/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Instalar/ }));
    expect(screen.getByText(/Toque em Compartilhar/)).toBeTruthy();
    expect(screen.getByText(/Adicionar à Tela de Início/)).toBeTruthy();
    expect(IOS_PASSOS).toHaveLength(3);
  });

  it("no Android o botão dispara a janela nativa e a folha some", async () => {
    setUa(ANDROID);
    render(<InstallSheet />);
    // Sem o gatilho do Chrome, a folha já aparece, com o caminho pelo menu.
    expect(screen.getByTestId("install-sheet")).toBeTruthy();
    const e = promptEvent();
    act(() => void window.dispatchEvent(e));
    fireEvent.click(screen.getByRole("button", { name: /Instalar/ }));
    await act(async () => {});
    expect(e.prompt).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("install-sheet")).toBeNull();
  });

  it("Android sem o gatilho do Chrome: Instalar mostra o passo a passo pelo menu", () => {
    setUa(ANDROID);
    render(<InstallSheet />);
    fireEvent.click(screen.getByRole("button", { name: /Instalar/ }));
    expect(screen.getByText(/menu do Chrome/)).toBeTruthy();
    expect(screen.getByText(/Como instalar no Android/)).toBeTruthy();
  });

  it("fechar guarda a data e o aviso não volta", () => {
    setUa(IPHONE);
    const { unmount } = render(<InstallSheet />);
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    expect(localStorage.getItem("ps.install.dismissedAt")).toBeTruthy();
    unmount();
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
  });

  it("não aparece no computador, já instalado ou fora do painel e do portal", () => {
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    setUa(IPHONE);
    standalone = true;
    cleanup();
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    standalone = false;
    pathname = "/entrar/";
    cleanup();
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
  });

  it("com armazenamento vazio (iPhone), o manifest da página já leva a área: equipe e tutor", async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = (b: Blob | MediaSource) => (blobs.push(b as Blob), `blob:${blobs.length}`);
    URL.revokeObjectURL = () => {};
    const leitura = async () => JSON.parse(await blobs[blobs.length - 1]!.text()) as { start_url: string };
    pathname = "/app/agenda/";
    const a = render(<InstallSheet />);
    expect(document.querySelector('link[rel="manifest"]')!.getAttribute("href")).toMatch(/^blob:/);
    expect((await leitura()).start_url).toBe(`${window.location.origin}/app/`);
    a.unmount();
    pathname = "/ctd/portal/";
    render(<InstallSheet />);
    expect((await leitura()).start_url).toBe(`${window.location.origin}/ctd/portal/`);
  });

  it("entrada genérica sem nada guardado mostra a escolha, sem assumir o portal nem gravar a área", () => {
    render(<Abrir />);
    expect(screen.getByTestId("escolha-area")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sou da equipe" }).getAttribute("href")).toMatch(/^\/entrar/);
    expect(screen.getByRole("link", { name: "Sou tutor" })).toBeTruthy();
    expect(localStorage.getItem("ps.area")).toBeNull();
  });

  it("login de equipe guardado: ver o portal não troca a área do ícone", () => {
    localStorage.setItem("petsystem.refresh", "tok");
    pathname = "/portal/";
    render(<InstallSheet />);
    expect(localStorage.getItem("ps.area")).toBeNull();
  });

  it("lembra a área aberta para o ícone cair nela", () => {
    pathname = "/ctd/portal/";
    render(<InstallSheet />);
    expect(localStorage.getItem("ps.area")).toBe("portal");
    cleanup();
    pathname = "/app/agenda/";
    render(<InstallSheet />);
    expect(localStorage.getItem("ps.area")).toBe("app");
  });
});

describe("arquivos", () => {
  const rd = (f: string) => readFileSync(resolve(__dirname, f), "utf8");
  it("manifest abre na entrada que escolhe a área", () => {
    const m = JSON.parse(rd("../../public/manifest.webmanifest")) as { start_url: string; display: string; short_name: string };
    expect(m.start_url).toBe("/app/");
    expect(m.display).toBe("standalone");
    expect(m.short_name).toBe("Pet System");
  });
  it("respeita a área segura do iPhone", () => {
    expect(rd("../app/layout.tsx")).toMatch(/viewportFit: "cover"/);
    expect(rd("../app/layout.tsx")).toMatch(/appleWebApp/);
    const css = rd("../styles/celular.css");
    expect(css).toMatch(/\.shell \.topbar \{[^}]*safe-area-inset-top/);
    expect(css).toMatch(/\.portal-top \{[^}]*safe-area-inset-top/);
    expect(css).toMatch(/safe-area-inset-bottom/);
  });
});

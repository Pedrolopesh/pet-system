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

import { ANDROID_VANTAGENS, InstallSheet, IOS_PASSOS, telaDeUso } from "@/components/InstallSheet";
import { nomeCurto, usePublicarMarca } from "@/lib/marca";
import { destinoDoIcone } from "@/app/inicio/Abrir";
import { manifestoDaArea, portalPath } from "@/lib/manifesto";
import { Abrir } from "@/app/inicio/Abrir";
import { dentroDeOutroApp, dispensado, DISMISS_DAYS, plataforma } from "@/lib/install";

const UA = window.navigator.userAgent;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile";
const IPHONE_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Mobile/15E148 Instagram 320.0";
const setUa =(ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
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
  const entrar = () => localStorage.setItem("petsystem.refresh", "tok");
  const Marca = ({ nome }: { nome: string }) => (usePublicarMarca(nome, null), null);

  it("iPhone, depois do login: três passos, nome curto da creche e Entendi só fecha", () => {
    setUa(IPHONE);
    entrar();
    render(
      <>
        <Marca nome="CTD - Centro de Treinamento Canino" />
        <InstallSheet />
      </>,
    );
    expect(screen.getByText("Coloque CTD na tela do iPhone")).toBeTruthy();
    expect(screen.getByText("São três toques, aqui mesmo no Safari.")).toBeTruthy();
    expect(screen.getByText("Toque em Compartilhar")).toBeTruthy();
    expect(screen.getByText("Não achou? Toque antes nos três pontos.")).toBeTruthy();
    expect(screen.getByText("Escolha na lista")).toBeTruthy();
    expect(screen.getByText("Adicionar à Tela de Início")).toBeTruthy();
    expect(screen.getByText("Toque em Adicionar")).toBeTruthy();
    expect(screen.getByText("No alto da tela, à direita.")).toBeTruthy();
    expect(screen.getByText("Depois, abra pelo ícone novo na tela de início.")).toBeTruthy();
    expect(IOS_PASSOS).toHaveLength(3);
    // Folha: dialog com a cabeça própria, o X e o rodapé com os dois botões.
    expect(document.querySelector("dialog.folha .folha-rodape")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(document.querySelector("dialog.folha[open]")).toBeNull();
    expect(localStorage.getItem("ps.install.dismissedAt")).toBeNull();
  });

  it("Agora não e o X guardam a data e o aviso não volta", () => {
    setUa(IPHONE);
    entrar();
    const a = render(<InstallSheet />);
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(localStorage.getItem("ps.install.dismissedAt")).toBeTruthy();
    a.unmount();
    expect(render(<InstallSheet />).queryByTestId("install-sheet")).toBeNull();
    cleanup();
    localStorage.removeItem("ps.install.dismissedAt");
    render(<InstallSheet />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(localStorage.getItem("ps.install.dismissedAt")).toBeTruthy();
  });

  it("Android: só depois que o Chrome libera a instalação; o botão abre a janela do sistema", async () => {
    setUa(ANDROID);
    entrar();
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    const e = promptEvent();
    act(() => void window.dispatchEvent(e));
    expect(screen.getByText("Instale o aplicativo Pet System")).toBeTruthy();
    expect(screen.getByText("Ele fica na tela inicial do celular, com o ícone da creche.")).toBeTruthy();
    for (const v of ANDROID_VANTAGENS) expect(screen.getByText(v)).toBeTruthy();
    expect(ANDROID_VANTAGENS).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicativo" }));
    await act(async () => {});
    expect(e.prompt).toHaveBeenCalledOnce();
    expect(document.querySelector("dialog.folha[open]")).toBeNull();
  });

  it("aberto dentro de outro aplicativo (Instagram), pede para abrir no Safari", () => {
    setUa(IPHONE_INSTAGRAM);
    entrar();
    expect(dentroDeOutroApp(IPHONE_INSTAGRAM)).toBe(true);
    expect(dentroDeOutroApp("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Mobile/15E148")).toBe(true);
    expect(dentroDeOutroApp(IPHONE)).toBe(false);
    expect(dentroDeOutroApp(ANDROID)).toBe(false);
    render(<InstallSheet />);
    expect(screen.getByText("Abra no Safari")).toBeTruthy();
    expect(screen.getByText("Escolha Abrir no Safari")).toBeTruthy();
    expect(screen.queryByText("Toque em Compartilhar")).toBeNull();
    expect(screen.getByRole("button", { name: "Copiar endereço" })).toBeTruthy();
  });

  it("não abre por cima de outra folha nem de algo sendo digitado; abre quando liberar", async () => {
    setUa(IPHONE);
    entrar();
    const outra = document.createElement("dialog");
    outra.setAttribute("open", "");
    document.body.appendChild(outra);
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    outra.remove();
    await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
    expect(screen.getByTestId("install-sheet")).toBeTruthy();
    cleanup();

    const campo = document.createElement("textarea");
    document.body.appendChild(campo);
    campo.focus();
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    act(() => campo.blur());
    await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
    expect(screen.queryByTestId("install-sheet")).toBeTruthy();
    campo.remove();
  });

  it("só depois do login", () => {
    setUa(IPHONE);
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    pathname = "/ctd/portal/";
    cleanup();
    render(<InstallSheet />);
    expect(screen.queryByTestId("install-sheet")).toBeNull();
    localStorage.setItem("petsystem.tutor.ctd", "jwt");
    cleanup();
    render(<InstallSheet />);
    expect(screen.getByTestId("install-sheet")).toBeTruthy();
  });

  it("não aparece no computador, já instalado ou fora do painel e do portal", () => {
    entrar();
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

  it("nome curto da creche", () => {
    expect(nomeCurto("CTD - Centro de Treinamento Canino")).toBe("CTD");
    expect(nomeCurto("Creche Feliz")).toBe("Creche Feliz");
    expect(nomeCurto("Centro de Treinamento Canino Brasil")).toBe("Centro");
  });

  it("o manifesto leva o nome da creche", () => {
    expect(manifestoDaArea("https://x.app", "portal", "/ctd/portal/", { name: "CTD - Centro de Treinamento Canino", short: "CTD" })).toMatchObject({
      name: "CTD - Centro de Treinamento Canino",
      short_name: "CTD",
    });
  });

  it("o rodapé segue a folha: botões de 52 px e a cabeça cresce com o nome", () => {
    const css = readFileSync(resolve(__dirname, "../styles/celular.css"), "utf8");
    expect(css).toMatch(/\.install-acoes \.btn \{[^}]*min-height: 52px/);
    const folha = readFileSync(resolve(__dirname, "../styles/folha.css"), "utf8");
    expect(folha).toMatch(/\.folha-cabeca\.livre \{[^}]*height: auto/);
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

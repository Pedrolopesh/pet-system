import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallApp, IOS_HINT } from "@/components/portal/InstallApp";

let standalone = false;
const UA = window.navigator.userAgent;

// jsdom não tem matchMedia: stub controlado por teste.
beforeEach(() => {
  window.matchMedia = (q: string) => ({ matches: standalone && q.includes("display-mode: standalone") }) as MediaQueryList;
});
afterEach(() => {
  standalone = false;
  Object.defineProperty(window.navigator, "userAgent", { value: UA, configurable: true });
  cleanup();
});

function promptEvent() {
  const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void> };
  e.prompt = vi.fn(() => Promise.resolve());
  return e;
}

describe("InstallApp", () => {
  it("não mostra convite quando o navegador não oferece a instalação", () => {
    render(<InstallApp />);
    expect(screen.queryByRole("button", { name: "Instalar aplicativo" })).toBeNull();
    expect(screen.queryByText(IOS_HINT)).toBeNull();
  });

  it("no Android/Chrome o botão dispara o prompt nativo e some depois", async () => {
    render(<InstallApp />);
    const e = promptEvent();
    act(() => void window.dispatchEvent(e));
    fireEvent.click(screen.getByRole("button", { name: "Instalar aplicativo" }));
    await act(async () => {});
    expect(e.prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Instalar aplicativo" })).toBeNull();
  });

  it("some depois que o app já está instalado (standalone)", () => {
    standalone = true;
    render(<InstallApp />);
    act(() => void window.dispatchEvent(promptEvent()));
    expect(screen.queryByRole("button", { name: "Instalar aplicativo" })).toBeNull();
  });

  it("no iPhone mostra a dica fixa no lugar do prompt", () => {
    Object.defineProperty(window.navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari", configurable: true });
    render(<InstallApp />);
    expect(screen.getByText("No iPhone: Compartilhar > Adicionar à Tela de Início")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Instalar aplicativo" })).toBeNull();
  });
});

describe("arquivos do PWA", () => {
  const pub = (f: string) => resolve(__dirname, "../../public", f);
  const manifest = JSON.parse(readFileSync(pub("manifest.webmanifest"), "utf8")) as {
    name: string;
    start_url: string;
    display: string;
    theme_color: string;
    icons: { sizes: string; src: string }[];
  };

  it("manifest com nome, start_url, standalone, cor da marca e ícones 192 e 512", () => {
    expect(manifest.name).toBe("Pet System");
    expect(manifest.start_url).toBe("/portal/");
    expect(manifest.display).toBe("standalone");
    const brand = /--brand:\s*(#[0-9a-f]{6})/i.exec(readFileSync(resolve(__dirname, "../styles/base.css"), "utf8"))?.[1];
    expect(manifest.theme_color.toLowerCase()).toBe(brand?.toLowerCase());
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });

  it("ícones PNG existem, incluindo o de 180 do iPhone", () => {
    for (const i of manifest.icons) expect(readFileSync(pub(i.src.replace(/^\//, ""))).subarray(1, 4).toString()).toBe("PNG");
    const apple = readFileSync(pub("icons/apple-touch-icon.png"));
    expect(apple.readUInt32BE(16)).toBe(180);
    expect(apple.readUInt32BE(20)).toBe(180);
  });

  it("service worker só guarda a página offline e responde a ela quando a navegação falha", () => {
    const sw = readFileSync(pub("sw.js"), "utf8");
    expect(sw).toContain('"/offline.html"');
    expect(sw).toContain('req.mode !== "navigate"');
    expect(sw).not.toMatch(/cache\.put|addAll/);
  });

  it("offline.html é autocontido, com a marca e sem recursos externos", () => {
    const html = readFileSync(pub("offline.html"), "utf8");
    expect(html).toContain("Sem conexão");
    expect(html).toContain("Pet System");
    expect(html).not.toMatch(/<link|<script|src=/);
  });
});

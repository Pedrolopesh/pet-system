import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, setSessionLostHandler, tokens } from "@/lib/http";
import { SessionProvider, useSession } from "@/lib/session";

/** PET-223: a entrada na demo não pode perder a sessão por um 401 atrasado nem gastar o refresh duas vezes. */
const resposta = (status: number, corpo: unknown = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const me = {
  user: { id: "u1", name: "Dona", email: "d@x.com", role: "owner" },
  shop: { id: "s1", name: "Creche", slug: "creche", businessTypes: ["creche"] },
};
const auth = { accessToken: "acesso-demo", refreshToken: "renova-demo", expiresIn: 900, ...me }; // scan-allow: tokens falsos do teste
const naoAutorizado = () => resposta(401, { code: "UNAUTHORIZED", message: "x" });

beforeEach(async () => {
  await new Promise((r) => setTimeout(r, 5)); // solta a trava de renovação do teste anterior
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setSessionLostHandler(() => {});
});

describe("401 atrasado depois da entrada", () => {
  it("não apaga os tokens novos nem derruba a sessão: repete com o token atual", async () => {
    const perdida = vi.fn();
    setSessionLostHandler(perdida);
    let soltar: (() => void) | null = null;
    const chamadas: (string | null)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const cabecalho = new Headers(init.headers).get("Authorization");
        chamadas.push(cabecalho);
        if (!cabecalho) await new Promise<void>((r) => (soltar = r));
        return cabecalho ? resposta(200, { ok: true }) : naoAutorizado();
      }),
    );
    const pendente = request<{ ok: boolean }>("/dados");
    await waitFor(() => expect(soltar).not.toBeNull());
    tokens.set(auth); // o start() da demo termina enquanto a chamada antiga está no ar
    (soltar as unknown as () => void)();
    await expect(pendente).resolves.toEqual({ ok: true });
    expect(chamadas).toEqual([null, "Bearer acesso-demo"]);
    expect(tokens.access()).toBe("acesso-demo");
    expect(tokens.refresh()).toBe("renova-demo");
    expect(perdida).not.toHaveBeenCalled();
  });

  it("um 401 de verdade (sem renovação) continua apagando a sessão", async () => {
    const perdida = vi.fn();
    setSessionLostHandler(perdida);
    tokens.set(auth);
    window.localStorage.removeItem("petsystem.refresh");
    vi.stubGlobal("fetch", vi.fn(async () => naoAutorizado()));
    await expect(request("/dados")).rejects.toMatchObject({ status: 401 });
    expect(tokens.access()).toBeNull();
    expect(perdida).toHaveBeenCalledOnce();
  });

  it("renovação recusada continua apagando a sessão", async () => {
    const perdida = vi.fn();
    setSessionLostHandler(perdida);
    tokens.set(auth);
    vi.stubGlobal("fetch", vi.fn(async () => naoAutorizado()));
    await expect(request("/dados")).rejects.toMatchObject({ status: 401 });
    expect(tokens.refresh()).toBeNull();
    expect(perdida).toHaveBeenCalledOnce();
  });
});

describe("restore() simultâneo", () => {
  it("duas chamadas fazem uma renovação só", async () => {
    window.localStorage.setItem("petsystem.refresh", "renova-antigo");
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url.replace(/^.*\/v1/, ""));
        return url.endsWith("/auth/refresh") ? resposta(200, auth) : resposta(200, me);
      }),
    );
    const wrapper = ({ children }: { children: ReactNode }) => <SessionProvider>{children}</SessionProvider>;
    const { result } = renderHook(() => useSession(), { wrapper });
    let ok: boolean[] = [];
    await act(async () => {
      ok = await Promise.all([result.current.restore(), result.current.restore()]);
    });
    expect(ok).toEqual([true, true]);
    expect(urls.filter((u) => u === "/auth/refresh")).toHaveLength(1);
    expect(result.current.me?.shop.name).toBe("Creche");
  });
});

describe("falha em /auth/demo", () => {
  it("mostra o erro em /entrar/ e o botão volta a ficar ativo", async () => {
    vi.resetModules();
    vi.doMock("next/navigation", () => ({
      useSearchParams: () => new URLSearchParams(""),
      useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
    }));
    vi.doMock("@/lib/session", () => ({ useSession: () => ({ me: null, start: vi.fn(), restore: vi.fn(async () => false) }) }));
    vi.doMock("@/lib/api", () => ({
      authApi: {
        demo: vi.fn(async () => {
          throw new Error("falhou");
        }),
        login: vi.fn(),
        signup: vi.fn(),
      },
    }));
    const { default: Entrar } = await import("@/app/entrar/page");
    render(<Entrar />);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar na creche de demonstração" }));
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    const botao = screen.getByRole("button", { name: "Entrar na creche de demonstração" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    vi.doUnmock("@/lib/session");
    vi.doUnmock("@/lib/api");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, REQUEST_TIMEOUT_MS, request } from "@/lib/http";
import { friendly } from "@/lib/messages";

/** PET-240: todo pedido tem tempo-limite de 15 s; ao estourar vira ApiError TIMEOUT com mensagem amigável. */
function fetchPendente() {
  return vi.fn((_url: string, init?: RequestInit) =>
    new Promise<Response>((_ok, falha) => {
      init?.signal?.addEventListener("abort", () => falha(new DOMException("abortado", "AbortError")));
    }),
  );
}

describe("lib/http: tempo-limite", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("o limite é de 15 s", () => {
    expect(REQUEST_TIMEOUT_MS).toBe(15_000);
  });

  it("estoura em 15 s e vira ApiError TIMEOUT, não antes", async () => {
    const fetchMock = fetchPendente();
    vi.stubGlobal("fetch", fetchMock);
    let erro: unknown;
    const p = request("/auth/demo", { method: "POST" }).catch((e) => (erro = e));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(erro).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(erro).toBeInstanceOf(ApiError);
    expect(erro).toMatchObject({ status: 0, code: "TIMEOUT" });
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(friendly(erro)).toBe((erro as ApiError).message);
    expect((erro as ApiError).message).toMatch(/demorou/i);
  });

  it("falha de rede continua sendo NETWORK", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("falhou")));
    await expect(request("/x")).rejects.toMatchObject({ status: 0, code: "NETWORK" });
  });

  it("resposta dentro do prazo passa e o cronômetro é desligado", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 })));
    await expect(request("/x")).resolves.toEqual({ ok: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });
});

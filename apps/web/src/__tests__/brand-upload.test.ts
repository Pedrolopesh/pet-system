import { afterEach, describe, expect, it, vi } from "vitest";
import { brandApi } from "@/lib/api";

afterEach(() => vi.unstubAllGlobals());

describe("brandApi", () => {
  it("envia o arquivo como multipart no campo file, sem forçar JSON", async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(JSON.stringify({ logoUrl: "u" }), { status: 200 })));
    vi.stubGlobal("fetch", fetch);
    const file = new File(["x"], "logo.png", { type: "image/png" });
    await brandApi.upload("logo", file);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toMatch(/\/v1\/account\/brand\/logo$/);
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
    expect(new Headers(init.headers).get("Content-Type")).toBeNull();
  });

  it("a cor vai como JSON", async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetch);
    await brandApi.color({ brandColor: "#047857" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toMatch(/\/v1\/account\/brand\/color$/);
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe(JSON.stringify({ brandColor: "#047857" }));
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });
});

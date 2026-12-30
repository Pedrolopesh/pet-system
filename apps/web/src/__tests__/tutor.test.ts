import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tutorApi, tutorToken } from "@/lib/tutor";

afterEach(() => vi.unstubAllGlobals());

describe("token do tutor", () => {
  beforeEach(() => localStorage.clear());
  it("fica separado por loja", () => {
    tutorToken.set("loja-a", "token-a");
    tutorToken.set("loja-b", "token-b");
    expect(tutorToken.get("loja-a")).toBe("token-a");
    tutorToken.clear("loja-a");
    expect(tutorToken.get("loja-a")).toBeNull();
    expect(tutorToken.get("loja-b")).toBe("token-b");
  });
});

describe("endereço de busca do tutor (PET-205)", () => {
  it("salva com PUT, não POST, mantendo o corpo", async () => {
    const fetch = vi.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(new Response(JSON.stringify({ client: { pickupAddress: "Rua do Tutor, 200" } }), { status: 200 })),
    );
    vi.stubGlobal("fetch", fetch);
    await tutorApi.pickupAddress("loja-a", "Rua do Tutor, 200");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toMatch(/\/v1\/tutor\/pickup-address$/);
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(JSON.stringify({ pickupAddress: "Rua do Tutor, 200" }));
  });
});

import type { Account, Me, Shop } from "@petsystem/contracts";
import { can } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

let me: Me;
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me,
    ready: true,
    restore: () => Promise.resolve(true),
    reload: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    can: (action: Parameters<typeof can>[1]) => can(me.user.role, action),
  }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/configuracoes/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  accountApi: {
    get: () => Promise.resolve({ shop: me.shop, members: [], invites: [], usage: { users: 1, professionals: 0 } } satisfies Account),
    rules: () => Promise.resolve({ daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 }),
  },
}));

import SettingsPage from "@/app/app/configuracoes/page";
import { ToastProvider } from "@/lib/toast";

afterEach(cleanup);
const css = (n: string) => readFileSync(join(process.cwd(), "src/styles", n), "utf8");

const shop = (types: Shop["businessTypes"]): Shop => ({
  id: "s1",
  name: "Creche Exemplo",
  isDemo: false,
  businessTypes: types,
  plan: "pro",
  trialEndsAt: null,
  opensAt: "08:00",
  closesAt: "19:00",
  slug: "exemplo",
  bookingEnabled: false,
  bookingNoticeHours: 2,
  cancelNoticeHours: 4,
  bookingWindowDays: 30,
  transportPickupStart: "07:00",
  transportPickupEnd: "08:00",
  transportReturnStart: "15:00",
  transportReturnEnd: "17:00",
  transportMinutesPerStop: 8,
  transportWarnStops: 2,
  transportLateMinutes: 15,
  transportOrderRoles: ["dono", "gerente", "motorista"],
  transportEmailWithoutPush: true,
  transportGoEarly: true,
  logoUrl: null,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
});
const asOwner = (types: Shop["businessTypes"]) =>
  (me = { user: { id: "u1", name: "Ana", email: "a@exemplo.com", role: "dono" }, shop: shop(types) });

describe("Configurações e a Marca da creche", () => {
  it("loja com creche: só um link para a aba Marca da creche, sem o seletor de cores repetido", async () => {
    asOwner(["creche"]);
    render(<ToastProvider><SettingsPage /></ToastProvider>);
    const link = await screen.findByRole("link", { name: "Abrir Marca da creche" });
    expect(link.getAttribute("href")).toMatch(/^\/app\/marca\/?$/);
    expect(screen.queryByText("Cores da marca")).toBeNull();
  });

  it("loja sem creche mantém o cartão de Marca em Configurações", async () => {
    asOwner(["petshop"]);
    render(<ToastProvider><SettingsPage /></ToastProvider>);
    expect(await screen.findByRole("heading", { name: "Marca" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Abrir Marca da creche" })).toBeNull();
  });
});

describe("esteira do Hoje e seletor Dia/Semana", () => {
  it("a esteira é neutra, sem tracejado nem cor de destaque", () => {
    const m = css("design.css").match(/\.guide-rail \{([^}]*)\}/)!;
    expect(m[1]).toMatch(/background: var\(--bg\)/);
    expect(m[1]).toMatch(/border-top: 1px solid var\(--line\)/);
    expect(m[1]).not.toMatch(/dashed|--destaque/);
  });

  it("o seletor tem fundo branco, contorno e texto escuro na opção não marcada", () => {
    const c = css("components.css");
    expect(c).toMatch(/\.segmented \{[^}]*background: var\(--surface\);[^}]*border: 1px solid var\(--line-strong\)/);
    expect(c).toMatch(/\.segmented button \{[^}]*color: var\(--ink\)/);
  });
});

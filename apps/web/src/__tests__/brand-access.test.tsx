import type { Account, Me, Shop, UserRole } from "@petsystem/contracts";
import { can } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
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
  usePathname: () => "/app/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  accountApi: { get: () => Promise.resolve({ shop: me.shop, members: [], invites: [], usage: { users: 1, professionals: 0 } } satisfies Account), rules: () => Promise.resolve({ daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 }) },
}));

import SettingsPage from "@/app/app/configuracoes/page";
import { AppShell } from "@/components/app/AppShell";
import { ToastProvider } from "@/lib/toast";

afterEach(cleanup);

const shop = (brand: Partial<Shop> = {}): Shop => ({
  id: "s1",
  name: "Creche Patinhas",
  isDemo: false,
  businessTypes: ["petshop"],
  plan: "pro",
  trialEndsAt: null,
  opensAt: "08:00",
  closesAt: "19:00",
  slug: "patinhas",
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
  ...brand,
});
const as = (role: UserRole, s = shop()) => (me = { user: { id: "u1", name: "Ana", email: "a@exemplo.com", role }, shop: s });

describe("seção Marca em Configurações", () => {
  it("o dono vê a seção Marca", async () => {
    as("dono");
    render(<ToastProvider><SettingsPage /></ToastProvider>);
    expect(await screen.findByRole("heading", { name: "Marca" })).toBeTruthy();
  });

  it.each(["gerente", "atendente"] as const)("%s não vê a seção Marca", async (role) => {
    as(role);
    render(<ToastProvider><SettingsPage /></ToastProvider>);
    expect(await screen.findByRole("heading", { name: "Sua loja" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Marca" })).toBeNull();
  });
});

describe("menu do app", () => {
  it("sem marca, mostra o logo do Pet System", () => {
    as("atendente");
    const { container } = render(<AppShell>x</AppShell>);
    expect(container.querySelector(".topbar .brand .logo")).not.toBeNull();
    expect(container.querySelector(".shop-logo")).toBeNull();
  });

  it("com logo e cor da loja, mostra o logo dela e troca --brand", () => {
    as("atendente", shop({ logoUrl: "https://img.exemplo.com/l.webp", brandColor: "#047857" }));
    const { container } = render(<AppShell>x</AppShell>);
    expect(container.querySelector<HTMLImageElement>(".shop-logo")!.src).toBe("https://img.exemplo.com/l.webp");
    expect(container.querySelector(".topbar .brand .logo")).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--brand")).toBe("#047857");
  });
});

import type { Me, Shop } from "@petsystem/contracts";
import { can } from "@petsystem/contracts";
import { cleanup, render } from "@testing-library/react";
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

import { AppShell } from "@/components/app/AppShell";

afterEach(cleanup);

const shop = (over: Partial<Shop>): Shop =>
  ({
    id: "s1",
    name: "Creche Patinhas",
    isDemo: false,
    businessTypes: ["creche"],
    plan: "pro",
    trialEndsAt: null,
    opensAt: "08:00",
    closesAt: "19:00",
    slug: "patinhas",
    logoUrl: null,
    coverUrl: null,
    brandColor: null,
    brandBarColor: null,
    brandAccentColor: null,
    ...over,
  }) as Shop;
const as = (s: Shop) => (me = { user: { id: "u1", name: "Ana", email: "a@exemplo.com", role: "dono" }, shop: s });

describe("PET-246 · topo da creche", () => {
  it("sem logo próprio, mostra o nome e as iniciais da loja, nunca o logo de outra creche", () => {
    as(shop({}));
    const { container } = render(<AppShell>x</AppShell>);
    expect(container.querySelector(".topbar .brand-text strong")!.textContent).toBe("Creche Patinhas");
    expect(container.querySelector("img.creche-mark")).toBeNull();
    expect(container.querySelector("span.creche-mark")!.textContent).toBe("CP");
  });

  it("com logo próprio, mostra o logo da loja", () => {
    as(shop({ logoUrl: "https://img.exemplo.com/l.webp" }));
    const { container } = render(<AppShell>x</AppShell>);
    expect(container.querySelector<HTMLImageElement>("img.creche-mark")!.src).toBe("https://img.exemplo.com/l.webp");
  });
});

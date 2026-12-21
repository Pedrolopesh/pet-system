import type { Account } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ACCOUNT = {
  shop: {
    id: "s1", name: "CTD", opensAt: "08:00", closesAt: "19:00", businessTypes: ["creche"], plan: "teste",
    trialEndsAt: null, isDemo: false, bookingEnabled: true, slug: "ctd", bookingNoticeHours: 2,
    cancelNoticeHours: 2, bookingWindowDays: 7,
  },
  members: [{ id: "u1", name: "Marina Costa", email: "marina@exemplo.com", role: "dono", lastLoginAt: null }],
  invites: [],
  usage: { users: 1, professionals: 0 },
} as unknown as Account;

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { id: "u1", name: "Marina Costa", role: "dono" }, shop: { id: "s1", name: "CTD", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
    reload: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  accountApi: { get: vi.fn(async () => ACCOUNT), updateShop: vi.fn(), changePlan: vi.fn(), invite: vi.fn(), changeRole: vi.fn(), removeMember: vi.fn(), revokeInvite: vi.fn(), updateBooking: vi.fn(), rules: vi.fn(async () => ({ daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 })), updateRules: vi.fn() },
  instagramApi: { settings: vi.fn(async () => null) },
}));

import SettingsPage from "@/app/app/configuracoes/page";

afterEach(cleanup);

describe("PET-94 configurações /app/configuracoes/", () => {
  it("um grupo aberto por vez: sua loja abre e o plano fica fechado até tocar nele", async () => {
    render(<SettingsPage />);
    expect((await screen.findByRole("button", { name: /Sua loja/ })).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByLabelText("Nome")).toBeTruthy();
    expect(screen.queryByText(/Em uso:/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Plano/ }));
    expect(screen.getByText(/Em uso:/)).toBeTruthy();
    expect(screen.queryByLabelText("Nome")).toBeNull();
    expect(screen.getByRole("button", { name: /Plano/ }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Pessoas com acesso/ }));
    expect(screen.queryByText(/Em uso:/)).toBeNull();
    expect(screen.getByText("Convidar alguém")).toBeTruthy();
  });

  it("o hash #plano abre o grupo do plano e um hash desconhecido abre sua loja", async () => {
    window.location.hash = "#plano";
    render(<SettingsPage />);
    expect(await screen.findByText(/Em uso:/)).toBeTruthy();
    expect(screen.queryByLabelText("Nome")).toBeNull();
    cleanup();
    window.location.hash = "#nada";
    render(<SettingsPage />);
    expect(await screen.findByLabelText("Nome")).toBeTruthy();
    window.location.hash = "";
  });

  it("os alvos pequenos das configurações medem 44 px e o acordeão tem seta", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.shell\.settings-route \.chip,\s*\.shell\.settings-route \.btn\.sm,\s*\.shell\.settings-route \.select\.sm,\s*\.shell\.settings-route \.segmented button \{\s*min-height: 44px;\s*\}/);
    expect(css).toMatch(/\.settings \.acc-head\[aria-expanded="true"\] svg \{\s*transform: rotate\(180deg\);\s*\}/);
  });
});
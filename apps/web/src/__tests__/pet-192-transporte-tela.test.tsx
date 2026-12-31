import type { Account } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ACCOUNT = {
  shop: {
    id: "s1", name: "CTD - Centro de Treinamento Canino", opensAt: "08:00", closesAt: "19:00",
    businessTypes: ["creche"], plan: "teste", trialEndsAt: null, isDemo: false,
    bookingEnabled: true, slug: "ctd", bookingNoticeHours: 2, cancelNoticeHours: 2, bookingWindowDays: 7,
    transportPickupStart: "07:00", transportPickupEnd: "08:00", transportReturnStart: "15:00",
    transportReturnEnd: "17:00", transportMinutesPerStop: 8, transportWarnStops: 2,
    transportLateMinutes: 15, transportOrderRoles: ["dono", "gerente", "motorista"],
    transportEmailWithoutPush: true,
    transportGoEarly: true,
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
  accountApi: {
    get: vi.fn(async () => ACCOUNT), updateShop: vi.fn(), changePlan: vi.fn(), invite: vi.fn(),
    changeRole: vi.fn(), removeMember: vi.fn(), revokeInvite: vi.fn(), updateBooking: vi.fn(),
    updateTransport: vi.fn(), rules: vi.fn(async () => ({ daycareSlots: 20, boardingSlots: 15, vanSeats: 10, overbookPercent: 110 })),
    updateRules: vi.fn(),
  },
  instagramApi: { settings: vi.fn(async () => null) },
}));

import SettingsPage from "@/app/app/configuracoes/page";

afterEach(cleanup);

describe("PET-192 transporte na primeira tela de Configurações", () => {
  it("o card de Transporte já vem aberto, logo após Sua loja, sem precisar abrir acordeão", async () => {
    render(<SettingsPage />);
    expect(await screen.findByLabelText("Busca começa às")).toBeTruthy();
    expect((screen.getByLabelText("Busca começa às") as HTMLInputElement).value).toBe("07:00");
    expect((screen.getByLabelText("Minutos por parada") as HTMLInputElement).value).toBe("8");
    expect(screen.getByRole("heading", { name: "Transporte" })).toBeTruthy();
  });
});

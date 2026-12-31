import type { MenuOverrides, Shop, TransportOrderRole } from '@petsystem/contracts';

import type { Prisma } from '../../generated/prisma/client.js';

export const SHOP_SELECT = {
  id: true,
  name: true,
  isDemo: true,
  businessTypes: true,
  plan: true,
  trialEndsAt: true,
  opensAt: true,
  closesAt: true,
  slug: true,
  bookingEnabled: true,
  bookingNoticeHours: true,
  cancelNoticeHours: true,
  bookingWindowDays: true,
  transportPickupStart: true,
  transportPickupEnd: true,
  transportReturnStart: true,
  transportReturnEnd: true,
  transportMinutesPerStop: true,
  transportWarnStops: true,
  transportLateMinutes: true,
  transportOrderRoles: true,
  transportEmailWithoutPush: true,
  transportGoEarly: true,
  logoUrl: true,
  coverUrl: true,
  brandColor: true,
  brandBarColor: true,
  brandAccentColor: true,
  menuOverrides: true,
} satisfies Prisma.ShopSelect;

export const toShop = (s: Prisma.ShopGetPayload<{ select: typeof SHOP_SELECT }>): Shop => ({
  ...s,
  transportOrderRoles: s.transportOrderRoles as TransportOrderRole[],
  menuOverrides: (s.menuOverrides ?? {}) as MenuOverrides,
  trialEndsAt: s.trialEndsAt?.toISOString() ?? null,
});

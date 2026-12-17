import type { Prisma } from '../../generated/prisma/client.js';

/**
 * O recorte da linha do post que o marketing usa (e a pasta dele no bucket de mídia). Fica em
 * arquivo próprio para o serviço de arte e o serviço de posts não se importarem um ao outro.
 */

/** Pasta da foto e da arte do post no bucket de mídia: shops/{shopId}/marketing/. */
export const marketingFolder = (shopId: string): string => `shops/${shopId}/marketing/`;

export const MARKETING_POST_SELECT = {
  id: true,
  type: true,
  status: true,
  headline: true,
  text: true,
  caption: true,
  consentNote: true,
  photoUrl: true,
  artUrl: true,
  scheduledAt: true,
  publishedAt: true,
  updatedAt: true,
} satisfies Prisma.MarketingPostSelect;

export type MarketingPostRow = Prisma.MarketingPostGetPayload<{
  select: typeof MARKETING_POST_SELECT;
}>;
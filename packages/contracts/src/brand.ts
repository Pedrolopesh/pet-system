import { z } from 'zod';

/** Marca do Pet System, usada quando a loja não configurou a dela. Design A: ação petróleo. */
export const DEFAULT_BRAND_COLOR = '#0b6570';

/** Contraste mínimo da cor principal com texto branco (WCAG AA). */
export const MIN_BRAND_CONTRAST = 4.5;

/** Imagens da marca: logo e capa (foto do topo do portal). */
export const BRAND_IMAGE_KINDS = ['logo', 'capa'] as const;
export const brandImageKindSchema = z.enum(BRAND_IMAGE_KINDS);
export type BrandImageKind = z.infer<typeof brandImageKindSchema>;

/** Maior arquivo aceito no envio: 30 MB, para não barrar foto de celular. */
export const BRAND_MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
/** Só JPG, PNG e WebP. SVG e GIF são recusados. */
export const BRAND_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Lado maior da imagem depois de compactada, sem cortar nem ampliar. */
export const BRAND_IMAGE_MAX_SIDE: Record<BrandImageKind, number> = { logo: 512, capa: 1600 };
export const BRAND_WEBP_QUALITY = 85;

/** As 10 cores prontas da seção Marca. Todas passam no contraste com o branco. */
export const BRAND_PRESETS: readonly { name: string; color: string }[] = [
  { name: 'Petróleo Pet System', color: DEFAULT_BRAND_COLOR },
  { name: 'Violeta', color: '#7c3aed' },
  { name: 'Anil', color: '#4f46e5' },
  { name: 'Azul', color: '#2563eb' },
  { name: 'Petróleo', color: '#0e7490' },
  { name: 'Verde', color: '#047857' },
  { name: 'Caramelo', color: '#b45309' },
  { name: 'Laranja', color: '#c2410c' },
  { name: 'Vermelho', color: '#be123c' },
  { name: 'Rosa', color: '#be185d' },
];

const HEX = /^#[0-9a-f]{6}$/;

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const toHex = (rgb: Rgb): string =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** Luminância relativa (WCAG 2.x). */
function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste da cor com texto branco, de 1 a 21. */
export const contrastWithWhite = (hex: string): number =>
  1.05 / (luminance(hex.toLowerCase()) + 0.05);

export const isReadableBrandColor = (hex: string): boolean =>
  HEX.test(hex.toLowerCase()) && contrastWithWhite(hex) >= MIN_BRAND_CONTRAST;

const mix = (hex: string, target: Rgb, amount: number): string => {
  const rgb = toRgb(hex);
  return toHex(rgb.map((c, i) => c + (target[i]! - c) * amount) as Rgb);
};

export type BrandTones = { brand: string; deep: string; ink: string; soft: string; mist: string };

/**
 * Os 4 tons derivados da cor principal, nas mesmas proporções de sempre
 * (#0b6570 → deep #08454c, ink #053237, soft #e2ecee, mist #f0f6f6).
 */
export function brandTones(color: string): BrandTones {
  const brand = color.toLowerCase();
  return {
    brand,
    deep: mix(brand, [0, 0, 0], 0.32),
    ink: mix(brand, [0, 0, 0], 0.51),
    soft: mix(brand, [255, 255, 255], 0.88),
    mist: mix(brand, [255, 255, 255], 0.94),
  };
}

/** Cor principal em #RRGGBB, legível com texto branco. */
export const brandColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(HEX, 'use uma cor no formato #RRGGBB')
  .refine(
    (hex) => contrastWithWhite(hex) >= MIN_BRAND_CONTRAST,
    `a cor precisa de contraste mínimo de ${MIN_BRAND_CONTRAST}:1 com texto branco`,
  );

/** Texto escuro usado sobre barra e destaque claros (o mesmo do tema do app). */
export const BRAND_DARK_TEXT = '#111111';

/** Contraste da cor com o texto escuro do tema. */
export const contrastWithDark = (hex: string): number =>
  (luminance(hex.toLowerCase()) + 0.05) / (luminance(BRAND_DARK_TEXT) + 0.05);

/** Barra e destaque aceitam cor clara ou escura, desde que o texto (branco ou escuro) passe de 4,5:1. */
export const isReadableOnBar = (hex: string): boolean =>
  HEX.test(hex.toLowerCase()) &&
  Math.max(contrastWithWhite(hex), contrastWithDark(hex)) >= MIN_BRAND_CONTRAST;

/** Cor da barra ou do destaque em #RRGGBB, com texto legível por cima. */
export const brandBarColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(HEX, 'use uma cor no formato #RRGGBB')
  .refine(
    isReadableOnBar,
    `a cor precisa de contraste mínimo de ${MIN_BRAND_CONTRAST}:1 com o texto por cima`,
  );

/**
 * As três cores da marca: `brandColor` é a ação (botões), `brandBarColor` a barra e
 * `brandAccentColor` o destaque. `null` volta ao padrão; campo ausente não muda. Barra e destaque
 * sem cor própria nascem da cor de ação.
 */
export const brandColorInputSchema = z.object({
  brandColor: brandColorSchema.nullable(),
  brandBarColor: brandBarColorSchema.nullable().optional(),
  brandAccentColor: brandBarColorSchema.nullable().optional(),
});
export type BrandColorInput = z.infer<typeof brandColorInputSchema>;

/** Campos da marca que a API devolve na loja e no portal. Sem marca, tudo `null`. */
export type ShopBrand = {
  logoUrl: string | null;
  coverUrl: string | null;
  brandColor: string | null;
  brandBarColor: string | null;
  brandAccentColor: string | null;
};

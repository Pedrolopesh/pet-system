import { describe, expect, it } from 'vitest';

import {
  BRAND_IMAGE_MAX_SIDE,
  BRAND_IMAGE_TYPES,
  BRAND_MAX_UPLOAD_BYTES,
  BRAND_PRESETS,
  brandColorInputSchema,
  brandColorSchema,
  brandTones,
  can,
  contrastWithWhite,
  DEFAULT_BRAND_COLOR,
  isReadableBrandColor,
  USER_ROLES,
} from './index.js';

describe('permissão editBrand', () => {
  it('no começo é só do dono', () => {
    expect(USER_ROLES.filter((role) => can(role, 'editBrand'))).toEqual(['dono']);
  });
});

describe('cor da marca', () => {
  it('aceita #RRGGBB e normaliza para minúsculas', () => {
    expect(brandColorSchema.parse('#BA2BD2')).toBe('#ba2bd2');
    expect(brandColorSchema.parse(' #047857 ')).toBe('#047857');
  });

  it('recusa formatos que não são #RRGGBB', () => {
    for (const bad of ['ba2bd2', '#abc', '#ba2bd2ff', 'roxo', '#gg0000', ''])
      expect(brandColorSchema.safeParse(bad).success).toBe(false);
  });

  it('recusa cor com contraste menor que 4,5:1 com texto branco (#ffff00)', () => {
    expect(contrastWithWhite('#ffff00')).toBeLessThan(4.5);
    expect(brandColorSchema.safeParse('#ffff00').success).toBe(false);
    expect(isReadableBrandColor('#ffff00')).toBe(false);
  });

  it('calcula o contraste como a WCAG', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 5);
    expect(contrastWithWhite('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastWithWhite(DEFAULT_BRAND_COLOR)).toBeGreaterThanOrEqual(4.5);
  });

  it('null volta para a cor padrão', () => {
    expect(brandColorInputSchema.parse({ brandColor: null })).toEqual({ brandColor: null });
  });

  it('tem 10 cores prontas, diferentes e todas legíveis, começando pelo padrão', () => {
    expect(BRAND_PRESETS).toHaveLength(10);
    expect(BRAND_PRESETS[0]!.color).toBe(DEFAULT_BRAND_COLOR);
    expect(new Set(BRAND_PRESETS.map((p) => p.color)).size).toBe(10);
    for (const p of BRAND_PRESETS) expect(brandColorSchema.safeParse(p.color).success).toBe(true);
  });
});

describe('tons da marca', () => {
  const near = (a: string, b: string) => {
    const diff = [1, 3, 5].map((i) =>
      Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)),
    );
    expect(Math.max(...diff)).toBeLessThanOrEqual(10);
  };

  it('calcula deep, ink, soft e mist perto da paleta original a partir de #ba2bd2', () => {
    const t = brandTones(DEFAULT_BRAND_COLOR);
    expect(t.brand).toBe('#ba2bd2');
    near(t.deep, '#7e1d94');
    near(t.ink, '#5b1470');
    near(t.soft, '#f6e8fa');
    near(t.mist, '#fbf4fd');
  });

  it('devolve #RRGGBB, mais escuros em deep/ink e mais claros em soft/mist', () => {
    const t = brandTones('#047857');
    for (const tone of Object.values(t)) expect(tone).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastWithWhite(t.ink)).toBeGreaterThan(contrastWithWhite(t.deep));
    expect(contrastWithWhite(t.deep)).toBeGreaterThan(contrastWithWhite(t.brand));
    expect(contrastWithWhite(t.soft)).toBeLessThan(contrastWithWhite(t.brand));
    expect(contrastWithWhite(t.mist)).toBeLessThan(contrastWithWhite(t.soft));
  });
});

describe('regras de envio', () => {
  it('30 MB, só JPG, PNG e WebP, logo 512px e capa 1600px', () => {
    expect(BRAND_MAX_UPLOAD_BYTES).toBe(30 * 1024 * 1024);
    expect([...BRAND_IMAGE_TYPES]).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(BRAND_IMAGE_MAX_SIDE).toEqual({ logo: 512, capa: 1600 });
  });
});

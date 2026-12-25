import { describe, expect, it } from 'vitest';

import { brandBarColorSchema, brandColorInputSchema, isReadableOnBar } from './brand.js';

describe('três cores da marca (PET-128)', () => {
  it('barra e destaque aceitam cor clara (texto escuro) e escura (texto branco)', () => {
    expect(brandBarColorSchema.parse('#FDE68A')).toBe('#fde68a');
    expect(brandBarColorSchema.parse('#17313b')).toBe('#17313b');
    expect(isReadableOnBar('#ffff00')).toBe(true);
  });

  it('recusa cor sem contraste de 4,5:1 nem com branco nem com o texto escuro', () => {
    expect(isReadableOnBar('#787878')).toBe(false);
    expect(brandBarColorSchema.safeParse('#787878').success).toBe(false);
    expect(brandBarColorSchema.safeParse('roxo').success).toBe(false);
  });

  it('a entrada aceita só a cor principal (loja antiga) ou as três, e null volta ao padrão', () => {
    expect(brandColorInputSchema.parse({ brandColor: '#047857' })).toEqual({ brandColor: '#047857' });
    expect(
      brandColorInputSchema.parse({
        brandColor: '#047857',
        brandBarColor: '#FDE68A',
        brandAccentColor: null,
      }),
    ).toEqual({ brandColor: '#047857', brandBarColor: '#fde68a', brandAccentColor: null });
    expect(
      brandColorInputSchema.safeParse({ brandColor: '#047857', brandBarColor: '#787878' }).success,
    ).toBe(false);
  });
});

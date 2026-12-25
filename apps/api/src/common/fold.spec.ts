import { describe, expect, it } from 'vitest';

import { fold } from './fold.js';

describe('fold (PET-139)', () => {
  it('tira acento e caixa para a busca achar "pacoca" em "Paçoca"', () => {
    expect(fold('Paçoca')).toBe('pacoca');
    expect(fold('  Vermífugo ')).toBe('vermifugo');
    expect(fold('pacoca')).toBe(fold('PAÇOCA'));
    expect(fold(null)).toBe('');
  });
});

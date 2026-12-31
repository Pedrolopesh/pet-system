import { describe, expect, it } from 'vitest';

import { shortVaccineName,VACCINES } from './index.js';

describe('shortVaccineName (PET-217)', () => {
  it('tira o trecho entre parênteses', () => {
    expect(shortVaccineName('V10 (polivalente canina)')).toBe('V10');
  });

  it('nome sem parêntese fica igual', () => {
    expect(shortVaccineName('Antirrábica')).toBe('Antirrábica');
  });

  it('nenhum nome do catálogo vira texto vazio ou com parêntese', () => {
    for (const v of VACCINES) {
      const name = v.name;
      expect(shortVaccineName(name)).not.toContain('(');
      expect(shortVaccineName(name).length).toBeGreaterThan(0);
    }
  });
});

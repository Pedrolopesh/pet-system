import { describe, expect, it } from 'vitest';

import { allocateProportionally } from './allocate.js';

describe('allocateProportionally', () => {
  it('soma exatamente o total quando a divisão é exata', () => {
    expect(allocateProportionally([8000, 2000], 5000)).toEqual([4000, 1000]);
  });

  it('distribui os centavos restantes por maiores restos', () => {
    expect(allocateProportionally([1000, 1000, 1000], 10000)).toEqual([3334, 3333, 3333]);
    expect(allocateProportionally([7000, 2000, 1000], 10000)).toEqual([7000, 2000, 1000]);
    expect(allocateProportionally([1000, 1000, 1000], 10001)).toEqual([3334, 3334, 3333]);
  });

  it('desempata pela ordem dos itens mesmo com partes inteiras diferentes', () => {
    expect(allocateProportionally([1, 4, 1], 4)).toEqual([1, 3, 0]);
  });

  it('a soma das cotas é sempre igual ao total', () => {
    for (let total = 1; total <= 1000; total += 1) {
      const weights = [3, 5, 7, 11];
      const values = allocateProportionally(weights, total);
      expect(values.reduce((sum, value) => sum + value, 0)).toBe(total);
    }
  });

  it('reparte igualmente quando todos os pesos são zero', () => {
    expect(allocateProportionally([0, 0, 0], 101)).toEqual([34, 34, 33]);
    expect(allocateProportionally([], 101)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';

import { serviceKindOf } from './portal.js';

describe('serviceKindOf', () => {
  it('ocupa vaga é creche ou hotel; van não é serviço de permanência', () => {
    expect(serviceKindOf({ serviceLine: 'creche', occupiesSlot: true, performerRole: null })).toBe('creche');
    expect(serviceKindOf({ serviceLine: 'hospedagem', occupiesSlot: true, performerRole: null })).toBe('hotel');
    expect(serviceKindOf({ serviceLine: 'transporte', occupiesSlot: true, performerRole: null })).toBeNull();
  });
  it('fora da vaga, só o que o banho executa é banho', () => {
    expect(serviceKindOf({ serviceLine: 'creche', occupiesSlot: false, performerRole: 'banho' })).toBe('banho');
    expect(serviceKindOf({ serviceLine: 'creche', occupiesSlot: false, performerRole: 'veterinario' })).toBeNull();
    expect(serviceKindOf({ serviceLine: 'creche', occupiesSlot: false, performerRole: null })).toBeNull();
  });
});

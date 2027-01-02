import { describe, expect, it } from 'vitest';

import { type Queue, queueWithoutValues, type RequestView } from './requests.js';

const line = { kind: 'diaria', productId: 'p', label: 'Creche', day: null, qty: 1, unit: 8000, total: 8000 } as const;
const req = {
  id: 'r',
  petName: 'Thor',
  total: 8000,
  lines: [line],
  payment: { amount: 8000, day: '2027-01-05', method: 'pix', receipt: 'X' },
  proposal: { lines: [line], total: 5000, startDay: 'a', endDay: 'b', message: '', changes: [] },
} as unknown as RequestView;

describe('queueWithoutValues (PET-275)', () => {
  it('não deixa nenhuma chave de valor nos pedidos, propostas e pagamentos', () => {
    const q = {
      today: '2027-01-05',
      now: '',
      pending: [req],
      waitingTutor: [req],
      recent: [req],
      payments: [req],
      rules: { daycareSlots: 1, boardingSlots: 1, vanSeats: 1, overbookPercent: 110 },
    } as unknown as Queue;
    const out = queueWithoutValues(q);
    const lists = JSON.stringify([out.pending, out.waitingTutor, out.recent, out.payments]);
    expect(lists).not.toMatch(/"(total|unit|amount|payment)"/);
    expect(lists).toContain('Creche');
  });
});

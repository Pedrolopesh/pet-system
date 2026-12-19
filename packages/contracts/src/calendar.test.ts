import { describe, expect, it } from 'vitest';

import { calendarItemSchema } from './calendar.js';

describe('calendarItemSchema', () => {
  it('aceita período de dia sem creche e zera o título', () => {
    const r = calendarItemSchema.parse({ kind: 'sem_creche', startDay: '2027-01-20', endDay: '2027-01-24', title: 'x' });
    expect(r).toEqual({ kind: 'sem_creche', startDay: '2027-01-20', endDay: '2027-01-24', title: null, description: null });
  });
  it('data única: fim igual ao início vira vazio', () => {
    expect(calendarItemSchema.parse({ kind: 'sem_transporte', startDay: '2026-12-24', endDay: '2026-12-24' }).endDay).toBeNull();
  });
  it('evento com título e descrição', () => {
    const r = calendarItemSchema.parse({ kind: 'evento', startDay: '2027-02-15', title: ' Festa da creche ', description: 'Com bolo' });
    expect(r).toMatchObject({ title: 'Festa da creche', description: 'Com bolo', endDay: null });
  });
  it('recusa fim antes do início, sem tipo, evento sem título e data inexistente', () => {
    expect(calendarItemSchema.safeParse({ kind: 'sem_creche', startDay: '2027-01-24', endDay: '2027-01-20' }).success).toBe(false);
    expect(calendarItemSchema.safeParse({ startDay: '2027-01-24' }).success).toBe(false);
    expect(calendarItemSchema.safeParse({ kind: 'evento', startDay: '2027-02-15', title: '  ' }).success).toBe(false);
    expect(calendarItemSchema.safeParse({ kind: 'evento', startDay: '2027-02-30', title: 'a' }).success).toBe(false);
  });
});

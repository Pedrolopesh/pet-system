import { describe, expect, it } from 'vitest';

import { splitByPlan } from '../packages/package-rules.js';
import {
  canConfirmReservations,
  isClosedWeekday,
  isOverdue,
  maskToWeekdays,
  vanRunsOn,
  weekdaysToMask,
} from './booking-rules.js';

describe('quem confirma reservas', () => {
  it('dono e gerente sempre; o atendente só se a creche não desligou', () => {
    expect(canConfirmReservations('dono', true, false)).toBe(true);
    expect(canConfirmReservations('gerente', true, false)).toBe(true);
    expect(canConfirmReservations('atendente', true, false)).toBe(false);
    expect(canConfirmReservations('atendente', true, true)).toBe(true);
  });

  it('regra vazia ou loja sem creche ficam como antes', () => {
    expect(canConfirmReservations('atendente', true, null)).toBe(true);
    expect(canConfirmReservations('atendente', false, false)).toBe(true);
  });
});

describe('prazo de resposta', () => {
  const sent = new Date('2026-12-21T12:00:00Z');
  it('passa do prazo só depois das horas configuradas', () => {
    expect(isOverdue(sent, 24, new Date('2026-12-22T12:00:00Z'))).toBe(false);
    expect(isOverdue(sent, 24, new Date('2026-12-22T12:00:01Z'))).toBe(true);
    expect(isOverdue(sent, null, new Date('2027-01-01T00:00:00Z'))).toBe(false);
  });
});

describe('dias com van', () => {
  const weekdays = [1, 2, 3, 4, 5];
  const base = { weekdays, exceptionSeats: undefined, calendarBlocked: false };
  const saturday = '2026-12-26';
  const monday = '2026-12-28';

  it('vale o dia da semana; sem regra, todos os dias', () => {
    expect(vanRunsOn(monday, base)).toBe(true);
    expect(vanRunsOn(saturday, base)).toBe(false);
    expect(vanRunsOn(saturday, { ...base, weekdays: null })).toBe(true);
  });

  it('a exceção da data manda, e o calendário sem transporte sempre tira', () => {
    expect(vanRunsOn(saturday, { ...base, exceptionSeats: 4 })).toBe(true);
    expect(vanRunsOn(monday, { ...base, exceptionSeats: 0 })).toBe(false);
    expect(vanRunsOn(monday, { ...base, exceptionSeats: null })).toBe(true);
    expect(vanRunsOn(monday, { ...base, calendarBlocked: true })).toBe(false);
  });

  it('guarda os dias em bits e devolve a mesma lista', () => {
    expect(maskToWeekdays(weekdaysToMask(weekdays))).toEqual(weekdays);
    expect(maskToWeekdays(weekdaysToMask([]))).toEqual([]);
  });
});

describe('dias fechados da loja', () => {
  it('domingo é fechado por padrão; segunda não', () => {
    expect(isClosedWeekday('2027-01-03', [0])).toBe(true);
    expect(isClosedWeekday('2027-01-04', [0])).toBe(false);
    expect(isClosedWeekday('2027-01-03', [])).toBe(false);
    expect(isClosedWeekday('2027-01-04', [0, 1])).toBe(true);
  });
});
describe('mensal com limite semanal', () => {
  it('plano de 3 dias: o 4º da semana vira diária avulsa; dia já contado não conta de novo', () => {
    const booked = new Set(['2026-12-28', '2026-12-29']);
    expect(splitByPlan(booked, ['2026-12-29', '2026-12-30', '2026-12-31'], 3)).toEqual({
      covered: ['2026-12-29', '2026-12-30'],
      single: ['2026-12-31'],
    });
  });
});

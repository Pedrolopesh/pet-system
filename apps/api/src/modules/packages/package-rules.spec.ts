import { describe, expect, it } from 'vitest';

import {
  byExpiry,
  expiresOn,
  isActive,
  remainingOf,
  weekBounds,
  weeklyCount,
} from './package-rules.js';

const at = (iso: string) => new Date(iso);

describe('regras do pacote e do mensal', () => {
  it('o vencimento é a compra mais os dias de validade; sem validade, sem vencimento', () => {
    const bought = at('2026-11-10T15:00:00Z');
    expect(expiresOn(bought, 60)?.toISOString()).toBe('2027-01-09T15:00:00.000Z');
    expect(expiresOn(bought, null)).toBeNull();
  });

  it('compra que vence hoje ainda vale hoje; depois do dia, não', () => {
    const bought = at('2026-11-10T15:00:00Z');
    const p = { expiresAt: expiresOn(bought, 2), daysBought: 10, daysUsed: 0 };
    // Vence 12/11 às 15h: vale durante o dia 12; a partir de 13/11 às 15h já não.
    expect(isActive(p, at('2026-11-11T08:00:00Z'))).toBe(true);
    expect(isActive(p, at('2026-11-12T14:00:00Z'))).toBe(true);
    expect(isActive(p, at('2026-11-12T23:59:59Z'))).toBe(true);
    expect(isActive(p, at('2026-11-13T15:00:01Z'))).toBe(false);
    expect(isActive({ ...p, daysUsed: 10 }, bought)).toBe(false);
    expect(isActive({ ...p, expiresAt: null, daysUsed: 0 }, at('2099-01-01T00:00:00Z'))).toBe(true);
  });

  it('o mensal sem validade nunca vence por tempo e tem saldo sem limite', () => {
    const p = { expiresAt: null, daysBought: null, daysUsed: 0 };
    expect(remainingOf(p)).toBe(Number.POSITIVE_INFINITY);
    expect(isActive(p, at('2099-01-01T00:00:00Z'))).toBe(true);
  });

  it('primeiro o que vence antes; sem vencimento fica por último', () => {
    const a = { expiresAt: at('2026-12-20T00:00:00Z'), purchasedAt: at('2026-11-01T00:00:00Z') };
    const b = { expiresAt: at('2026-12-01T00:00:00Z'), purchasedAt: at('2026-11-02T00:00:00Z') };
    const c = { expiresAt: null, purchasedAt: at('2026-11-03T00:00:00Z') };
    expect(byExpiry([a, c, b]).map((x) => x.purchasedAt)).toEqual([
      b.purchasedAt,
      a.purchasedAt,
      c.purchasedAt,
    ]);
  });

  it('a semana do mensal conta de segunda a domingo no fuso da loja', () => {
    const tz = 'America/Sao_Paulo';
    // 9/11/2026 é segunda; a semana vai de 0h de Brasília da segunda até 0h de Brasília da segunda seguinte.
    expect(weekBounds(at('2026-11-09T10:00:00Z'), tz)).toEqual({
      start: 1794193200000,
      end: 1794798000000,
    });
    // Domingo cai na semana que começou na segunda anterior.
    expect(weekBounds(at('2026-11-15T23:59:00Z'), tz)).toEqual(weekBounds(at('2026-11-09T10:00:00Z'), tz));
    // Já na segunda seguinte, a semana recomeça.
    expect(weekBounds(at('2026-11-16T05:00:00Z'), tz)).toEqual({
      start: 1794798000000,
      end: 1795402800000,
    });
  });

  it('o limite semanal conta os dias da semana, sem repetir o mesmo atendimento', () => {
    const tz = 'America/Sao_Paulo';
    // Semana de 9 a 15/11: três dias já usados.
    const usages = [
      { usedAt: at('2026-11-09T12:00:00Z'), appointmentId: 'a1' },
      { usedAt: at('2026-11-10T12:00:00Z'), appointmentId: 'a2' },
      { usedAt: at('2026-11-13T12:00:00Z'), appointmentId: 'a3' },
    ];
    const fourth = { appointmentId: 'a4', usedAt: at('2026-11-11T12:00:00Z') };
    // O 4º dia da semana passa a contar como 4.
    expect(weeklyCount(usages, fourth.usedAt, tz, fourth)).toBe(4);
    // O mesmo atendimento contado de novo não soma.
    expect(weeklyCount([...usages, { ...fourth }], fourth.usedAt, tz, fourth)).toBe(4);
    // Na semana seguinte começa de novo (a semana só tem o a3).
    expect(weeklyCount(usages, at('2026-11-17T12:00:00Z'), tz, null)).toBe(0);
  });

});


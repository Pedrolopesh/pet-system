import { describe, expect, it } from 'vitest';

import { AppError } from '../../common/app-error.js';
import {
  assertCapacity,
  assertCeiling,
  type Booking,
  bookingDays,
  bookingLockDays,
  dayOf,
  dbDay,
  limitOn,
  overCapacityStamp,
  periodDays,
} from './capacity.rules.js';

const TZ = 'America/Sao_Paulo';

// Uma diária de creche que ocupa vaga, das 9h às 18h de um dia (horário de Brasília).
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);
const booking = (over: Partial<Booking> = {}): Booking => ({
  serviceId: 'servico-1',
  serviceLine: 'creche',
  occupiesSlot: true,
  withTransport: false,
  startsAt: at('2026-11-11', '09:00'),
  endsAt: at('2026-11-11', '18:00'),
  ...over,
});

describe('dias que a reserva ocupa', () => {
  it('creche que ocupa vaga: 1 vaga no dia em que começa', () => {
    const days = bookingDays(booking(), TZ);
    expect(days.startDay).toBe('2026-11-11');
    expect(days.daycare).toEqual(['2026-11-11']);
    expect(days.boarding).toEqual([]);
    expect(days.transport).toEqual([]);
  });

  it('banho (sem ocupa vaga) nunca conta vaga', () => {
    const days = bookingDays(booking({ occupiesSlot: false, serviceLine: 'creche' }), TZ);
    expect(days).toMatchObject({ daycare: [], boarding: [], transport: [] });
  });

  it('hospedagem de sexta a domingo: noites de sexta e sábado', () => {
    const days = bookingDays(
      booking({
        serviceLine: 'hospedagem',
        startsAt: at('2026-11-13', '09:00'),
        endsAt: at('2026-11-15', '18:00'),
      }),
      TZ,
    );
    expect(days.boarding).toEqual(['2026-11-13', '2026-11-14']);
    expect(days.daycare).toEqual([]);
  });

  it('hospedagem com transporte: 1 lugar na entrada e 1 na saída', () => {
    const days = bookingDays(
      booking({
        serviceLine: 'hospedagem',
        withTransport: true,
        startsAt: at('2026-11-13', '09:00'),
        endsAt: at('2026-11-15', '18:00'),
      }),
      TZ,
    );
    expect(days.transport).toEqual(['2026-11-13', '2026-11-15']);
  });

  it('o dia é o da loja: 22h em Brasília ainda é o mesmo dia, mesmo já sendo o dia seguinte em UTC', () => {
    const days = bookingDays(
      booking({ startsAt: at('2026-11-11', '22:00'), endsAt: at('2026-11-11', '23:00') }),
      TZ,
    );
    expect(days.startDay).toBe('2026-11-11');
    expect(days.daycare).toEqual(['2026-11-11']);
  });

  it('dia de banco e dia de contrato são o mesmo dia', () => {
    expect(dayOf(dbDay('2026-12-25'))).toBe('2026-12-25');
    expect(periodDays('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(bookingLockDays('2026-11-13', '2026-11-15')).toEqual([
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]);
  });
});

describe('limite do dia', () => {
  it('campo vazio na exceção usa o número fixo; 0 fecha o dia', () => {
    const fixed = { daycareCapacity: 20, boardingCapacity: 8, transportSeats: 6 };
    expect(limitOn(fixed, null)).toEqual(fixed);
    const ex = (daycareCapacity: number | null) => ({
      id: 'ex-1',
      day: '2026-12-25',
      daycareCapacity,
      boardingCapacity: null,
      transportSeats: null,
      note: '',
    });
    expect(limitOn(fixed, ex(12)).daycareCapacity).toBe(12);
    expect(limitOn(fixed, ex(0)).daycareCapacity).toBe(0);
    expect(limitOn(null, null)).toEqual({ daycareCapacity: null, boardingCapacity: null, transportSeats: null });
  });
});

describe('recusa e encaixe', () => {
  const over = [
    { kind: 'creche' as const, day: '2026-11-11', used: 21, limit: 20, label: '21/20' },
  ];

  it('sem permissão de encaixe: 409 CAPACITY_FULL com o aviso', () => {
    try {
      assertCapacity(over, false, false);
      expect.unreachable();
    } catch (error) {
      const e = error as AppError;
      expect(e.getStatus()).toBe(409);
      expect(e.code).toBe('CAPACITY_FULL');
      expect(e.message).toContain('21/20');
      expect((e.details as { conflicts: unknown[] }).conflicts).toHaveLength(1);
    }
  });

  it('com permissão mas sem confirmação: 409 pedindo a confirmação', () => {
    try {
      assertCapacity(over, true, false);
      expect.unreachable();
    } catch (error) {
      const e = error as AppError;
      expect(e.getStatus()).toBe(409);
      expect(e.code).toBe('CAPACITY_FULL');
      expect(e.message).toContain('21/20');
      expect((e.details as { needsConfirmation: boolean }).needsConfirmation).toBe(true);
    }
  });

  it('com permissão e confirmação: encaixa e devolve os conflitos', () => {
    expect(assertCapacity(over, true, true)).toEqual(over);
  });

  it('sem conflito: passa direto', () => {
    expect(assertCapacity([], false, false)).toEqual([]);
  });

  it('transporte cheio tem código próprio', () => {
    const transport = [
      { kind: 'transporte' as const, day: '2026-11-11', used: 7, limit: 6, label: '7/6' },
    ];
    try {
      assertCapacity(transport, false, false);
      expect.unreachable();
    } catch (error) {
      expect((error as AppError).code).toBe('TRANSPORT_FULL');
      expect((error as AppError).message).toContain('7/6');
    }
  });

  it('PET-116: o teto de 110% deixa o encaixe até o arredondado para cima e barra o seguinte', () => {
    const day = (used: number, limit: number) => [
      { kind: 'creche' as const, day: '2026-11-11', used, limit, label: `${used}/${limit}` },
    ];
    expect(() => assertCeiling(day(22, 20), 110)).not.toThrow();
    expect(() => assertCeiling(day(23, 20), 110)).toThrow('máximo de 22');
    expect(() => assertCeiling(day(2, 1), 110)).not.toThrow();
    expect(() => assertCeiling(day(3, 1), 110)).toThrow('máximo de 2');
    expect(() => assertCeiling(day(2, 1), 100)).toThrow('máximo de 1');
  });

  it('PET-116: a van não tem percentual de encaixe', () => {
    const van = [{ kind: 'transporte' as const, day: '2026-11-11', used: 9, limit: 6, label: '9/6' }];
    expect(() => assertCeiling(van, 100)).not.toThrow();
  });

  it('a marca de encaixe guarda quem e quando', () => {
    const now = new Date('2026-11-11T12:00:00Z');
    expect(overCapacityStamp(over, 'gerente-1', now)).toEqual({
      overCapacity: true,
      overCapacityBy: 'gerente-1',
      overCapacityAt: now,
    });
    expect(overCapacityStamp([], 'gerente-1', now)).toEqual({
      overCapacity: false,
      overCapacityBy: null,
      overCapacityAt: null,
    });
  });
});
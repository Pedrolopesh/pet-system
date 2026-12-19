import { describe, expect, it } from 'vitest';

import {
  addDays,
  addedUsage,
  appointmentInputSchema,
  capacityConflicts,
  capacityExceptionInputSchema,
  capacitySettingsSchema,
  daySchema,
  effectiveLimit,
  PERMISSIONS,
  productInputSchema,
  type SlotUsage,
  slotUsage,
  tallyUsage,
  tutorBookingSchema,
} from './index.js';

const UUID = '8b0e1f2a-3c4d-4e5f-8a9b-0c1d2e3f4a5b';
const base ={ occupiesSlot: true, withTransport: false } as const;
const noLimits = { daycareCapacity: null, boardingCapacity: null, transportSeats: null };

describe('dias', () => {
  it('soma dias atravessando mês e ano', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('aceita só datas reais no formato AAAA-MM-DD', () => {
    expect(daySchema.safeParse('2026-12-25').success).toBe(true);
    expect(daySchema.safeParse('2026-02-30').success).toBe(false);
    expect(daySchema.safeParse('25/12/2026').success).toBe(false);
  });
});

describe('ocupação de um atendimento', () => {
  it('creche que ocupa vaga conta 1 vaga no dia em que começa', () => {
    expect(
      slotUsage({ ...base, serviceLine: 'creche', startDay: '2026-11-11', endDay: '2026-11-11' }),
    ).toEqual({ daycare: ['2026-11-11'], boarding: [], transport: [] });
  });

  it('banho, tosa, consulta e vacina (sem "ocupa vaga") nunca contam vaga', () => {
    expect(
      slotUsage({
        ...base,
        occupiesSlot: false,
        serviceLine: 'creche',
        startDay: '2026-11-11',
        endDay: '2026-11-11',
      }),
    ).toEqual({ daycare: [], boarding: [], transport: [] });
  });

  it('hospedagem de sexta a domingo ocupa as noites de sexta e sábado', () => {
    const u = slotUsage({
      ...base,
      serviceLine: 'hospedagem',
      startDay: '2026-11-13',
      endDay: '2026-11-15',
    });
    expect(u.boarding).toEqual(['2026-11-13', '2026-11-14']);
    expect(u.daycare).toEqual([]);
  });

  it('hospedagem com transporte ocupa 1 lugar na entrada e 1 na saída', () => {
    const u = slotUsage({
      ...base,
      withTransport: true,
      serviceLine: 'hospedagem',
      startDay: '2026-11-13',
      endDay: '2026-11-15',
    });
    expect(u.transport).toEqual(['2026-11-13', '2026-11-15']);
  });

  it('hospedagem que sai no mesmo dia conta a noite da entrada e 1 lugar', () => {
    const u = slotUsage({
      ...base,
      withTransport: true,
      serviceLine: 'hospedagem',
      startDay: '2026-11-13',
      endDay: '2026-11-13',
    });
    expect(u).toEqual({ daycare: [], boarding: ['2026-11-13'], transport: ['2026-11-13'] });
  });

  it('qualquer atendimento com transporte ocupa 1 lugar no dia, mesmo sem ocupar vaga', () => {
    const u = slotUsage({
      occupiesSlot: false,
      withTransport: true,
      serviceLine: 'creche',
      startDay: '2026-11-11',
      endDay: '2026-11-11',
    });
    expect(u).toEqual({ daycare: [], boarding: [], transport: ['2026-11-11'] });
  });

  it('remarcar só confere os dias novos', () => {
    const before: SlotUsage = { daycare: [], boarding: ['a', 'b'], transport: ['a'] };
    const after: SlotUsage = { daycare: [], boarding: ['b', 'c'], transport: ['a', 'c'] };
    expect(addedUsage(before, after)).toEqual({ daycare: [], boarding: ['c'], transport: ['c'] });
  });
});

describe('limites', () => {
  it('na exceção, o campo vazio usa o número fixo; 0 vale como dia fechado', () => {
    expect(effectiveLimit(20, null)).toBe(20);
    expect(effectiveLimit(20, undefined)).toBe(20);
    expect(effectiveLimit(20, 12)).toBe(12);
    expect(effectiveLimit(20, 0)).toBe(0);
    expect(effectiveLimit(null, null)).toBeNull();
  });

  const usage: SlotUsage = { daycare: ['d'], boarding: [], transport: ['d'] };

  it('a 21ª diária com 20 vagas estoura com o aviso "21/20"', () => {
    const conflicts = capacityConflicts(
      usage,
      (kind) => (kind === 'daycare' ? 20 : 0),
      () => ({ ...noLimits, daycareCapacity: 20 }),
    );
    expect(conflicts).toEqual([{ kind: 'creche', day: 'd', used: 21, limit: 20, label: '21/20' }]);
  });

  it('a 20ª cabe; sem limite nunca estoura', () => {
    expect(
      capacityConflicts(
        usage,
        () => 19,
        () => ({ ...noLimits, daycareCapacity: 20 }),
      ),
    ).toEqual([]);
    expect(
      capacityConflicts(
        usage,
        () => 500,
        () => noLimits,
      ),
    ).toEqual([]);
  });

  it('o 7º lugar na van de 6 estoura; transporte 0 recusa qualquer um', () => {
    const six = capacityConflicts(
      usage,
      (kind) => (kind === 'transport' ? 6 : 0),
      () => ({ ...noLimits, transportSeats: 6 }),
    );
    expect(six.map((c) => c.label)).toEqual(['7/6']);
    const zero = capacityConflicts(
      usage,
      () => 0,
      () => ({ ...noLimits, transportSeats: 0 }),
    );
    expect(zero).toEqual([{ kind: 'transporte', day: 'd', used: 1, limit: 0, label: '1/0' }]);
  });

  it('dia sem transporte não fecha a creche sozinho', () => {
    const onlyDaycare: SlotUsage = { daycare: ['d'], boarding: [], transport: [] };
    expect(
      capacityConflicts(
        onlyDaycare,
        () => 0,
        () => ({ daycareCapacity: 20, boardingCapacity: null, transportSeats: 0 }),
      ),
    ).toEqual([]);
  });

  it('o dia usado duas vezes (entrada e saída no mesmo dia) conta uma vaga só', () => {
    const sameDay: SlotUsage = { daycare: [], boarding: ['d', 'd'], transport: [] };
    const conflicts = capacityConflicts(
      sameDay,
      () => 7,
      () => ({ ...noLimits, boardingCapacity: 8 }),
    );
    expect(conflicts).toEqual([]);
  });

  it('soma o uso de vários atendimentos por dia', () => {
    const t = tallyUsage([
      { daycare: ['a'], boarding: [], transport: ['a'] },
      { daycare: ['a'], boarding: ['a', 'b'], transport: [] },
    ]);
    expect(t.daycare.get('a')).toBe(2);
    expect(t.boarding.get('b')).toBe(1);
    expect(t.transport.get('a')).toBe(1);
    expect(t.transport.get('b')).toBeUndefined();
  });
});

describe('schemas', () => {
  it('vagas e lugares: inteiro >= 0 ou vazio (sem limite)', () => {
    expect(capacitySettingsSchema.safeParse({ daycareCapacity: 20 }).success).toBe(true);
    expect(capacitySettingsSchema.safeParse({ transportSeats: null }).success).toBe(true);
    expect(capacitySettingsSchema.safeParse({ daycareCapacity: -1 }).success).toBe(false);
    expect(capacitySettingsSchema.safeParse({ boardingCapacity: 1.5 }).success).toBe(false);
  });

  it('exceção: campos vazios por padrão e dia obrigatório', () => {
    expect(capacityExceptionInputSchema.parse({ day: '2026-12-25', daycareCapacity: 0 })).toEqual({
      day: '2026-12-25',
      daycareCapacity: 0,
      boardingCapacity: null,
      transportSeats: null,
      note: '',
    });
    expect(capacityExceptionInputSchema.safeParse({ daycareCapacity: 0 }).success).toBe(false);
  });

  it('atendimento: transporte e confirmação desligados por padrão; saída ou duração', () => {
    const body = {
      clientId: UUID,
      petId: UUID,
      serviceId: UUID,
      startsAt: '2026-11-13T09:00:00-03:00',
    };
    const r = appointmentInputSchema.parse(body);
    expect(r.withTransport).toBe(false);
    expect(r.confirmOverCapacity).toBe(false);
    expect(
      appointmentInputSchema.safeParse({
        ...body,
        endsAt: '2026-11-15T18:00:00-03:00',
        durationMinutes: 60,
      }).success,
    ).toBe(false);
    expect(tutorBookingSchema.parse({ ...body, petId: body.petId }).withTransport).toBe(false);
  });

  it('"ocupa vaga" começa desligado e só vale em serviço de creche ou hospedagem', () => {
    const service = { name: 'Diária', category: 'servico', price: 1, cost: 0, stock: null };
    expect(productInputSchema.parse(service).occupiesSlot).toBe(false);
    expect(productInputSchema.safeParse({ ...service, occupiesSlot: true }).success).toBe(true);
    expect(
      productInputSchema.safeParse({
        ...service,
        occupiesSlot: true,
        billingType: 'transporte',
        serviceLine: 'transporte',
      }).success,
    ).toBe(false);
    expect(
      productInputSchema.safeParse({
        name: 'Ração',
        category: 'racao',
        price: 1,
        cost: 0,
        stock: 1,
        occupiesSlot: true,
      }).success,
    ).toBe(false);
  });

  it('só dono e gerente encaixam acima do limite', () => {
    expect(PERMISSIONS.overbook).toEqual(['dono', 'gerente']);
  });
});

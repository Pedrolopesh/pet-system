import { describe, expect, it } from 'vitest';

import { ageText, atLocalTime, expiredText, vaccineStatus } from './creche.rules.js';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('vaccineStatus', () => {
  it('sem nenhuma vacina: sem carteira', () => {
    expect(vaccineStatus([], '2026-12-15').state).toBe('sem_registro');
  });

  it('próxima dose passada: vencida, com os dias de atraso', () => {
    const s = vaccineStatus(
      [{ vaccine: 'Antirrábica', appliedAt: d('2025-12-02'), nextDoseAt: d('2026-12-02') }],
      '2026-12-15',
    );
    expect(s).toMatchObject({
      state: 'vencida',
      vaccine: 'Antirrábica',
      days: -13,
      label: 'Antirrábica vencida',
    });
    expect(expiredText(s)).toBe('Antirrábica vencida desde 02/12 (há 13 dias)');
  });

  it('PET-217: o rótulo usa o nome curto, sem parêntese; a ficha mantém o nome completo', () => {
    const s = vaccineStatus(
      [{ vaccine: 'V10 (polivalente canina)', appliedAt: d('2025-12-02'), nextDoseAt: d('2026-12-02') }],
      '2026-12-15',
    );
    expect(s.label).toBe('V10 vencida');
    expect(s.label).not.toContain('(');
    expect(s.vaccine).toBe('V10 (polivalente canina)');
    expect(expiredText(s)).toBe('V10 (polivalente canina) vencida desde 02/12 (há 13 dias)');
  });

  it('vence em até 30 dias: vence em breve', () => {
    const s = vaccineStatus(
      [{ vaccine: 'V10', appliedAt: d('2025-12-20'), nextDoseAt: d('2026-12-20') }],
      '2026-12-15',
    );
    expect(s).toMatchObject({ state: 'vence_em_breve', days: 5, label: 'V10 vence em 5 dias' });
  });

  it('vence em 15 dias entra como vence em breve e em 31 dias fica em dia', () => {
    expect(
      vaccineStatus(
        [{ vaccine: 'V10', appliedAt: d('2025-12-20'), nextDoseAt: d('2026-12-30') }],
        '2026-12-15',
      ),
    ).toMatchObject({ state: 'vence_em_breve', days: 15, label: 'V10 vence em 15 dias' });
    expect(
      vaccineStatus(
        [{ vaccine: 'V10', appliedAt: d('2025-12-20'), nextDoseAt: d('2027-01-15') }],
        '2026-12-15',
      ).state,
    ).toBe('em_dia');
  });

  it('vence hoje e amanhã: texto de pessoa, sem "em 0 dias"', () => {
    const doses = [{ vaccine: 'Antirrábica', appliedAt: d('2025-12-15'), nextDoseAt: d('2026-12-15') }];
    expect(vaccineStatus(doses, '2026-12-15')).toMatchObject({ days: 0, label: 'Antirrábica vence hoje' });
    expect(vaccineStatus(doses, '2026-12-14')).toMatchObject({ days: 1, label: 'Antirrábica vence amanhã' });
  });

  it('vale a dose mais recente de cada vacina: a renovada não conta como vencida', () => {
    const s = vaccineStatus(
      [
        { vaccine: 'V10', appliedAt: d('2025-01-10'), nextDoseAt: d('2026-01-10') },
        { vaccine: 'V10', appliedAt: d('2026-11-01'), nextDoseAt: d('2027-11-01') },
      ],
      '2026-12-15',
    );
    expect(s.state).toBe('em_dia');
  });

  it('manda a que vence primeiro', () => {
    const s = vaccineStatus(
      [
        { vaccine: 'V10', appliedAt: d('2026-01-01'), nextDoseAt: d('2026-12-18') },
        { vaccine: 'Gripe', appliedAt: d('2026-01-01'), nextDoseAt: d('2026-12-01') },
      ],
      '2026-12-15',
    );
    expect(s).toMatchObject({ state: 'vencida', vaccine: 'Gripe' });
  });
});

describe('ageText e atLocalTime', () => {
  it('idade em anos ou meses', () => {
    expect(ageText(d('2022-12-01'), '2026-12-15')).toBe('4 anos');
    expect(ageText(d('2026-04-20'), '2026-12-15')).toBe('7 meses');
    expect(ageText(null, '2026-12-15')).toBe('');
  });
  it('hora local vira instante a partir da meia-noite local', () => {
    expect(atLocalTime(new Date('2026-12-15T03:00:00Z'), '07:46').toISOString()).toBe(
      '2026-12-15T10:46:00.000Z',
    );
  });
});

import { describe, expect, it } from 'vitest';

import {
  can,
  DEFAULT_MARKETING_CONSENT,
  marketingPostCreateSchema,
  marketingPostUpdateSchema,
  marketingScheduleSchema,
  PLAN_LIMITS,
  PLANS,
} from './index.js';

const WHEN = '2026-12-20T14:30:00-03:00';

describe('marketing (PET-16)', () => {
  it('marketing está liberado em todos os planos, inclusive no Básico', () => {
    for (const plan of PLANS) expect(PLAN_LIMITS[plan].marketing).toBe(true);
  });

  it('montagem: tipo é um dos três modelos; os textos são opcionais', () => {
    const base = marketingPostCreateSchema.parse({ type: 'aviso' });
    expect(base).toMatchObject({ type: 'aviso', headline: '', text: '', caption: '' });
    expect(base.consentNote).toBe(DEFAULT_MARKETING_CONSENT);
    expect(marketingPostCreateSchema.safeParse({ type: 'enquete' }).success).toBe(false);
    expect(marketingPostCreateSchema.safeParse({}).success).toBe(false);
  });

  it('edição aceita mudar só a legenda e o lembrete de consentimento', () => {
    expect(
      marketingPostUpdateSchema.parse({ caption: 'Vem brincar!' }).caption,
    ).toBe('Vem brincar!');
    expect(
      marketingPostUpdateSchema.parse({ consentNote: 'Pergunte antes de fotografar.' }).consentNote,
    ).toBe('Pergunte antes de fotografar.');
    expect(marketingPostUpdateSchema.safeParse({}).success).toBe(false);
  });

  it('agendar exige o preview confirmado e hora com fuso', () => {
    expect(
      marketingScheduleSchema.safeParse({ preview: 'a'.repeat(16), scheduledAt: WHEN }).success,
    ).toBe(true);
    expect(
      marketingScheduleSchema.safeParse({ preview: 'curto', scheduledAt: WHEN }).success,
    ).toBe(false);
    expect(
      marketingScheduleSchema.safeParse({ preview: 'a'.repeat(16), scheduledAt: '2026-12-20' })
        .success,
    ).toBe(false);
    expect(
      marketingScheduleSchema.safeParse({ preview: 'a'.repeat(16), scheduledAt: 'ontem' }).success,
    ).toBe(false);
  });

  it('publicar, agendar e marcar como publicado é do dono e do gerente; montar e exportar é de todos', () => {
    expect(can('dono', 'publishMarketing')).toBe(true);
    expect(can('gerente', 'publishMarketing')).toBe(true);
    expect(can('atendente', 'publishMarketing')).toBe(false);
  });
});
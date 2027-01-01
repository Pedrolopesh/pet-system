import { describe, expect, it } from 'vitest';

import {
  buildMarketingTips,
  can,
  DEFAULT_MARKETING_CONSENT,
  MARKETING_TIPS,
  marketingPostCreateSchema,
  marketingPostUpdateSchema,
  marketingScheduleSchema,
  PLAN_LIMITS,
  PLANS,
  TIP_SEGMENTS,
  tipSegmentsFor,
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

describe('dicas de marketing (PET-17)', () => {
  it('cada segmento tem de 8 a 10 dicas, sem título repetido', () => {
    for (const seg of TIP_SEGMENTS) {
      const tips = MARKETING_TIPS[seg];
      expect(tips.length).toBeGreaterThanOrEqual(8);
      expect(tips.length).toBeLessThanOrEqual(10);
      expect(new Set(tips.map((t) => t.title)).size).toBe(tips.length);
    }
  });

  it('a dica da semana muda toda semana e só repete depois do ciclo inteiro', () => {
    for (const seg of TIP_SEGMENTS) {
      const n = MARKETING_TIPS[seg].length;
      const start = new Date('2026-12-21T12:00:00Z');
      const seen = new Set<string>();
      for (let w = 0; w < n; w++) {
        const at = new Date(start.getTime() + w * 7 * 86_400_000);
        seen.add(buildMarketingTips(seg, [seg], at).current.title);
      }
      expect(seen.size).toBe(n);
      const again = new Date(start.getTime() + n * 7 * 86_400_000);
      expect(buildMarketingTips(seg, [seg], again).current.title).toBe(
        buildMarketingTips(seg, [seg], start).current.title,
      );
    }
  });

  it('dentro da mesma semana a dica não muda', () => {
    const a = buildMarketingTips('creche', ['creche'], new Date('2026-12-21T00:00:00Z'));
    const b = buildMarketingTips('creche', ['creche'], new Date('2026-12-27T23:00:00Z'));
    expect(a.current.title).toBe(b.current.title);
  });

  it('os links são só os dois sites da Meta, em https', () => {
    const tips = buildMarketingTips('creche', ['creche'], new Date());
    expect(tips.links).toEqual({
      instagram: 'https://www.instagram.com',
      adsManager: 'https://www.facebook.com/ads/manager',
    });
  });

  it('creche e hotel têm cada um as suas dicas; loja sem tipo cai em pet shop', () => {
    expect(tipSegmentsFor(['creche'])).toEqual(['creche']);
    expect(tipSegmentsFor(['creche', 'hotel'])).toEqual(['creche', 'hotel']);
    expect(tipSegmentsFor(['clinica'])).toEqual(['clinica']);
    expect(tipSegmentsFor([])).toEqual(['petshop']);
  });
});
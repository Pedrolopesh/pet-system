import type { TutorMe } from '@petsystem/contracts';
import { describe, expect, it } from 'vitest';

import { loadEnv } from '../../config/env.js';
import { buildAssistantContext } from './assistant-context.js';

const me = {
  shop: {
    name: 'CTD',
    opensAt: '07:00',
    closesAt: '19:00',
    services: [{ id: 's1', name: 'Banho', price: 5000, durationMinutes: 60 }],
  },
  client: { id: 'c1', name: 'Ana Tutora', phone: '48988887777', email: 'ana@exemplo.com', pickupAddress: 'Rua A, 10' },
  pets: [
    {
      id: 'p1',
      name: 'Thor',
      species: 'cao',
      breed: 'Labrador',
      pickupAddress: null,
      photoUrl: 'https://img.exemplo.com/thor?assinatura=1',
      vaccines: [{ vaccine: 'V10', appliedAt: '2026-01-10', nextDoseAt: '2026-10-01', overdue: true }],
    },
  ],
  upcoming: [
    {
      id: 'a1',
      startsAt: '2026-11-11T12:00:00.000Z',
      service: 'Banho',
      pet: { id: 'p1', name: 'Thor' },
    },
  ],
} as unknown as TutorMe;

const all = ['pets', 'vaccines', 'upcoming', 'services', 'hours'] as const;

describe('dados que o agente do portal recebe (PET-36)', () => {
  it('traz pets, vacinas, agendamentos, serviços e horário, e nada de contato', () => {
    const text = buildAssistantContext(me, all, 'America/Sao_Paulo', '2026-11-10');
    expect(text).toContain('Thor (cao, Labrador)');
    expect(text).toContain('Vacina V10: aplicada em 10/01/2026, próxima dose em 01/10/2026 (vencida)');
    expect(text).toContain('Banho: R$ 50,00, 60 min');
    expect(text).toContain('das 07:00 às 19:00');
    expect(text).toMatch(/11\/11\/2026,? 09:00: Banho, pet Thor/);
    for (const secret of ['ana@exemplo.com', '48988887777', 'Ana Tutora', 'Rua A', 'img.exemplo.com', 'p1', 'c1']) {
      expect(text).not.toContain(secret);
    }
  });

  it('a lista de campos da configuração decide o que entra', () => {
    const text = buildAssistantContext(me, ['services'], 'America/Sao_Paulo', '2026-11-10');
    expect(text).toContain('Banho');
    expect(text).not.toContain('Thor');
    expect(text).not.toContain('V10');
    expect(text).not.toContain('07:00');
  });
});

describe('ASSISTANT_CONTEXT_FIELDS', () => {
  const base = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a'.repeat(32) }; // scan-allow: fake
  it('começa com todos os blocos', () => {
    expect(loadEnv(base).ASSISTANT_CONTEXT_FIELDS).toEqual(['pets', 'vaccines', 'upcoming', 'services', 'hours']);
  });
  it('aceita uma lista menor e recusa campo de contato', () => {
    expect(loadEnv({ ...base, ASSISTANT_CONTEXT_FIELDS: 'pets, services' }).ASSISTANT_CONTEXT_FIELDS).toEqual([
      'pets',
      'services',
    ]);
    expect(() => loadEnv({ ...base, ASSISTANT_CONTEXT_FIELDS: 'pets,email' })).toThrow(/ASSISTANT_CONTEXT_FIELDS/);
  });
});

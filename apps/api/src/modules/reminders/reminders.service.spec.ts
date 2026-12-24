import type { DueVaccine } from '@petsystem/contracts';
import { describe, expect, it } from 'vitest';

import { loadEnv } from '../../config/env.js';
import { vaccinesToSend } from './reminders.rules.js';
import { VaccineRemindersService } from './reminders.service.js';

const env = loadEnv({
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32), // scan-allow: fake
  CORS_ORIGINS: 'https://web.exemplo.com',
});

type Client = { id: string; shopId: string; name: string; email: string };
type Send = { shopId: string; email: string; day: string; vaccinationIds: string[] };
type Settings = { shopId: string; enabled: boolean; daysBefore: number; repeatDays: number };

const vaccine = (id: string, clientId: string, pet: string, nextDoseAt = '2026-11-20') =>
  ({
    id,
    vaccine: 'Antirrábica',
    nextDoseAt,
    overdue: false,
    pet: { id: `pet-${id}`, name: pet, species: 'cao' },
    client: { id: clientId, name: 'x', phone: '' },
  }) as DueVaccine;

/** Banco em memória só com o que o serviço usa, filtrando por loja como o Prisma faria. */
function setup(options: {
  settings: Settings[];
  clients: Client[];
  due: Record<string, DueVaccine[]>;
}) {
  const sends: Send[] = [];
  const mails: { shopId: string; to: string; subject: string; text: string }[] = [];
  const asked: { shopId: string; days: number }[] = [];
  let now = new Date('2026-11-10T12:00:00Z');
  const prisma = {
    vaccineReminderSettings: {
      findMany: () =>
        Promise.resolve(
          options.settings
            .filter((s) => s.enabled)
            .map((s) => ({ ...s, shop: { name: `Creche ${s.shopId}`, slug: s.shopId } })),
        ),
    },
    client: {
      findMany: ({ where }: { where: { shopId: string; id: { in: string[] } } }) =>
        Promise.resolve(
          options.clients.filter(
            (c) => c.shopId === where.shopId && where.id.in.includes(c.id) && c.email !== '',
          ),
        ),
    },
    vaccineReminderSend: {
      deleteMany: () => Promise.resolve({ count: 0 }),
      findMany: ({ where }: { where: { shopId: string; day: { gt: string } } }) =>
        Promise.resolve(sends.filter((s) => s.shopId === where.shopId && s.day > where.day.gt)),
      createMany: ({ data }: { data: Send[] }) => {
        const fresh = data.filter(
          (d) =>
            !sends.some((s) => s.shopId === d.shopId && s.email === d.email && s.day === d.day),
        );
        sends.push(...fresh);
        return Promise.resolve({ count: fresh.length });
      },
    },
  };
  const service = new VaccineRemindersService(
    prisma as never,
    {
      due: (shopId: string, days: number) => {
        asked.push({ shopId, days });
        return Promise.resolve(options.due[shopId] ?? []);
      },
    } as never,
    {
      send: (shopId: string, mail: { to: string; subject: string; text: string }) => {
        mails.push({ shopId, ...mail });
        return Promise.resolve();
      },
    } as never,
    { now: () => now } as never,
    env,
  );
  return {
    service,
    mails,
    asked,
    at: (iso: string) => {
      now = new Date(iso);
    },
  };
}

const on = (shopId: string): Settings => ({ shopId, enabled: true, daysBefore: 30, repeatDays: 7 });
const ana: Client = { id: 'ana', shopId: 'a', name: 'Ana', email: 'ana@exemplo.com' };

describe('aviso de vacina (PET-10)', () => {
  it('duas execuções no mesmo dia mandam um só e-mail, juntando pets e vacinas', async () => {
    const t = setup({
      settings: [on('a')],
      clients: [ana],
      due: { a: [vaccine('v1', 'ana', 'Bidu'), vaccine('v2', 'ana', 'Mel')] },
    });
    await t.service.run();
    await t.service.run();
    expect(t.mails).toHaveLength(1);
    expect(t.mails[0]?.text).toContain('Bidu: Antirrábica, vence em 20/11/2026');
    expect(t.mails[0]?.text).toContain('Mel: Antirrábica');
    expect(t.mails[0]?.text).toContain('https://web.exemplo.com/portal/?loja=a');
    expect(t.asked[0]).toEqual({ shopId: 'a', days: 30 });
  });

  it('repete só depois do intervalo configurado', async () => {
    const t = setup({ settings: [on('a')], clients: [ana], due: { a: [vaccine('v1', 'ana', 'Bidu')] } });
    await t.service.run();
    t.at('2026-11-16T12:00:00Z');
    await t.service.run();
    expect(t.mails).toHaveLength(1);
    t.at('2026-11-17T12:00:00Z');
    await t.service.run();
    expect(t.mails).toHaveLength(2);
  });

  it('vacina aplicada sai da lista e o aviso para', async () => {
    const due = { a: [vaccine('v1', 'ana', 'Bidu')] };
    const t = setup({ settings: [on('a')], clients: [ana], due });
    await t.service.run();
    due.a = [];
    t.at('2026-11-17T12:00:00Z');
    await t.service.run();
    expect(t.mails).toHaveLength(1);
  });

  it('desligado, nenhum e-mail sai', async () => {
    const t = setup({
      settings: [{ ...on('a'), enabled: false }],
      clients: [ana],
      due: { a: [vaccine('v1', 'ana', 'Bidu')] },
    });
    expect(await t.service.run()).toBe(0);
    expect(t.mails).toHaveLength(0);
  });

  it('pula tutor sem e-mail', async () => {
    const t = setup({
      settings: [on('a')],
      clients: [{ ...ana, email: '' }],
      due: { a: [vaccine('v1', 'ana', 'Bidu')] },
    });
    await t.service.run();
    expect(t.mails).toHaveLength(0);
  });

  it('uma creche nunca avisa tutor de outra', async () => {
    const t = setup({
      settings: [on('a'), { ...on('b'), enabled: false }],
      clients: [ana, { id: 'beto', shopId: 'b', name: 'Beto', email: 'beto@exemplo.com' }],
      // Mesmo que a consulta de vacinas trouxesse um tutor de outra loja, o cadastro é filtrado.
      due: { a: [vaccine('v1', 'ana', 'Bidu'), vaccine('v9', 'beto', 'Rex')] },
    });
    await t.service.run();
    expect(t.mails.map((m) => [m.shopId, m.to])).toEqual([['a', 'ana@exemplo.com']]);
    expect(t.mails[0]?.text).not.toContain('Rex');
  });

  it('vacina que entra na janela leva junto as já avisadas, sem segundo e-mail no dia', () => {
    const list = [vaccine('v1', 'ana', 'Bidu'), vaccine('v2', 'ana', 'Mel')];
    const sent = [{ day: '2026-11-08', vaccinationIds: ['v1'] }];
    expect(vaccinesToSend(list, sent, '2026-11-10', 7)).toEqual(list);
    expect(vaccinesToSend(list, sent, '2026-11-08', 7)).toEqual([]);
  });
});

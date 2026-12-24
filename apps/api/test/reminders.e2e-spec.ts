import type { AuthResponse } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { VaccineRemindersService } from '../src/modules/reminders/reminders.service.js';
import { bearer, createTestApp, type Ctx, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let other: AuthResponse;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  other = await signup(ctx);
});
afterAll(async () => ctx.app.close());

async function petWithDueVaccine(session: AuthResponse, email: string): Promise<void> {
  const client = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(session))
      .send({ name: 'Ana', phone: '11999990000', email, pets: [{ name: 'Bidu', species: 'cao' }] })
      .expect(201)
  ).body as { pets: { id: string }[] };
  await ctx
    .http()
    .post(`/v1/pets/${client.pets[0]!.id}/vaccinations`)
    .set(...bearer(session))
    .send({ vaccine: 'Antirrábica', appliedAt: '2025-11-20', nextDoseAt: '2026-11-20' })
    .expect(201);
}

describe('Aviso de vacina (PET-10)', () => {
  it('começa desligado; ligado manda um e-mail por dia e só para a própria creche', async () => {
    const mine = uniqueEmail('ana');
    const theirs = uniqueEmail('outra');
    await petWithDueVaccine(owner, mine);
    await petWithDueVaccine(other, theirs);
    const service = ctx.app.get(VaccineRemindersService);
    const mails = () => ctx.mailer.sent.filter((m) => m.to === mine || m.to === theirs);

    const initial = await ctx
      .http()
      .get('/v1/vaccine-reminders')
      .set(...bearer(owner))
      .expect(200);
    expect(initial.body).toEqual({ enabled: false, daysBefore: 30, repeatDays: 7 });
    await service.run();
    expect(mails()).toHaveLength(0);

    await ctx
      .http()
      .patch('/v1/vaccine-reminders')
      .set(...bearer(owner))
      .send({ enabled: true })
      .expect(200);
    await service.run();
    await service.run();
    expect(mails().map((m) => m.to)).toEqual([mine]);
  });
});

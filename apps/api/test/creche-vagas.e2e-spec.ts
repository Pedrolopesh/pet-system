import type {
  AuthResponse,
  ReleaseResult,
  ReserveResult,
  VagasDayDetail,
  VagasWeek,
  WaitEntry,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let today: string;

const addDays = (day: string, n: number): string =>
  new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const http = () => ctx.http();

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  await http()
    .post('/v1/products')
    .set(...bearer(owner))
    .send({
      category: 'servico',
      name: 'Diária',
      price: 9500,
      cost: 0,
      stock: null,
      durationMinutes: 540,
      billingType: 'diaria',
      serviceLine: 'creche',
      occupiesSlot: true,
    })
    .expect(201);
  await http()
    .patch('/v1/capacity/settings')
    .set(...bearer(owner))
    .send({ daycareCapacity: 2 })
    .expect(200);
  today = (await week()).today;
});
afterAll(async () => ctx.app.close());

const week = async (from?: string): Promise<VagasWeek> =>
  (
    await http()
      .get(`/v1/creche/vagas${from ? `?from=${from}` : ''}`)
      .set(...bearer(owner))
      .expect(200)
  ).body;
const detail = async (day: string): Promise<VagasDayDetail> =>
  (
    await http()
      .get(`/v1/creche/vagas/dia/${day}`)
      .set(...bearer(owner))
      .expect(200)
  ).body;

const pet = async (tutor: string, name: string): Promise<string> =>
  (
    await http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name: tutor, pets: [{ name, species: 'cao' }] })
      .expect(201)
  ).body.pets[0].id;

const reserve = (body: Record<string, unknown>) =>
  http()
    .post('/v1/creche/vagas/reservar')
    .set(...bearer(owner))
    .send(body);

describe('Agenda de vagas (PET-23)', () => {
  it('a semana mostra 7 dias com o limite e as vagas usadas', async () => {
    const w = await week(today);
    expect(w.days).toHaveLength(7);
    expect(w.limit).toBe(2);
    expect(w.days[0]).toMatchObject({
      day: today,
      used: 0,
      limit: 2,
      situation: 'aberta',
      isToday: true,
    });
  });

  it('reserva um dia, rejeita duplicata e mostra o pet na lista do dia', async () => {
    const day = addDays(today, 2);
    const thor = await pet('Lucas Andrade', 'Thor');
    const r = (await reserve({ petId: thor, day, time: '08:30' }).expect(201))
      .body as ReserveResult;
    expect(r.reserved).toEqual([day]);
    await reserve({ petId: thor, day }).expect(400);
    const d = await detail(day);
    expect(d.used).toBe(1);
    expect(d.rows[0]).toMatchObject({ petName: 'Thor', tutorName: 'Lucas Andrade', fixed: false });
    expect(d.rows[0]!.kind).toMatch(/^Só nesta /);
    expect(d.rows[0]!.packageLabel).toBe('Diária avulsa');
  });

  it('dia lotado: recusa a reserva, aceita a espera, e liberar uma vaga avisa a primeira da fila', async () => {
    const day = addDays(today, 3);
    const a = await pet('Ana Beatriz', 'Luna');
    const b = await pet('Carlos Melo', 'Fred');
    const c = await pet('Bruna Teles', 'Paçoca');
    const d = await pet('Marcos Paiva', 'Bento');
    await reserve({ petId: a, day }).expect(201);
    await reserve({ petId: b, day }).expect(201);
    await reserve({ petId: c, day }).expect(409);
    expect((await week(day)).days[0]!.situation).toBe('lotada');

    await reserve({ petId: c, day, waitlist: true }).expect(201);
    await http()
      .post('/v1/creche/vagas/espera')
      .set(...bearer(owner))
      .send({ petId: d, day })
      .expect(201);
    const listed = await detail(day);
    expect(listed.waiting.map((w) => [w.petName, w.position, w.next])).toEqual([
      ['Paçoca', 1, true],
      ['Bento', 2, false],
    ]);
    expect((await week(day)).days[0]!.waiting).toBe(2);

    const free = listed.rows.find((r) => r.petName === 'Fred')!;
    const out = (
      await http()
        .post('/v1/creche/vagas/liberar')
        .set(...bearer(owner))
        .send({
          appointmentId: free.appointmentId,
          reason: 'Tutor avisou que não vem',
          notify: true,
        })
        .expect(201)
    ).body as ReleaseResult;
    expect(out.notified).toEqual({ petName: 'Paçoca', tutorName: 'Bruna Teles' });
    // A liberação cria a reserva da primeira da fila: o dia volta a ficar lotado.
    const after = await detail(day);
    expect(after.used).toBe(2);
    expect(after.situation).toBe('lotada');
    expect(after.rows.map((r) => r.petName).sort()).toEqual(['Luna', 'Paçoca']);
    expect(after.waiting.map((w) => w.petName)).toEqual(['Bento']);
    // 04d: fica registrado quem liberou, quando e se a equipe marcou avisar o tutor.
    const freed = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: free.appointmentId },
    });
    expect(freed).toMatchObject({ status: 'cancelado', releaseNotify: true });
    expect(freed.releasedBy).toBeTruthy();
    expect(freed.releasedAt).toBeInstanceOf(Date);

    // A reserva criada da fila tem o serviço da diária e o horário da entrada, sem profissional.
    const created = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: after.rows.find((r) => r.petName === 'Paçoca')!.appointmentId },
      include: { service: true },
    });
    expect(created).toMatchObject({ status: 'agendado', employeeId: null, price: 9500 });
    expect(created.service.occupiesSlot).toBe(true);
    expect(created.startsAt.toISOString()).toBe(
      (
        await ctx.prisma.appointment.findUniqueOrThrow({
          where: { id: after.rows.find((r) => r.petName === 'Luna')!.appointmentId },
        })
      ).startsAt.toISOString(),
    ); // mesma hora de chegada (08:00) da entrada da fila
    expect(created).toMatchObject({ releaseNotify: true });
    expect(created.releasedBy).toBeTruthy();
    expect(created.releasedAt).toBeInstanceOf(Date);
    const taken = await ctx.prisma.waitlistEntry.findFirstOrThrow({
      where: { petId: c, day },
    });
    expect(taken.status).toBe('reservada');

    const left = (
      await http()
        .delete(`/v1/creche/vagas/espera/${after.waiting[0]!.id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as WaitEntry[];
    expect(left).toEqual([]);
  });

  it('04b: a diária nasce sem profissional, na abertura da loja, e duas reservas na última vaga não duplicam', async () => {
    const day = addDays(today, 11);
    const a = await pet('Paula Rocha', 'Lia');
    const b = await pet('Rui Lima', 'Max');
    const c = await pet('Edu Nunes', 'Dona');
    await reserve({ petId: a, day }).expect(201);
    // Duas ao mesmo tempo para a última vaga: uma passa, a outra recebe 409.
    const [r1, r2] = await Promise.all([reserve({ petId: b, day }), reserve({ petId: c, day })]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const d = await detail(day);
    expect(d.used).toBe(2);
    expect(d.rows).toHaveLength(2);
    const appt = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: d.rows[0]!.appointmentId },
      include: { service: true },
    });
    expect(appt.employeeId).toBeNull();
    expect(appt.service.occupiesSlot).toBe(true);
    expect(appt.endsAt.getTime() - appt.startsAt.getTime()).toBe(540 * 60_000);
    // Limite 0 na data: o dia fica sem vaga para reservar.
    const zero = addDays(today, 12);
    await http()
      .post('/v1/capacity/exceptions')
      .set(...bearer(owner))
      .send({ day: zero, daycareCapacity: 0 })
      .expect(201);
    const w = await week(zero);
    expect(w.days[0]!.situation).toBe('lotada');
    await reserve({ petId: a, day: zero }).expect(409);
  });

  it('04d: com o dia lotado, dar a vaga a quem está na espera não cria reserva nem tira da fila', async () => {
    const day = addDays(today, 13);
    const a = await pet('Ivo Sá', 'Nina');
    const b = await pet('Ana Dias', 'Teo');
    const c = await pet('Jo Alves', 'Zeca');
    const d = await pet('Lu Prado', 'Bia');
    await reserve({ petId: a, day }).expect(201);
    await reserve({ petId: b, day }).expect(201);
    await reserve({ petId: c, day, waitlist: true }).expect(201);
    const entry = (await detail(day)).waiting[0]!;
    await http()
      .post(`/v1/creche/vagas/espera/${entry.id}/reservar`)
      .set(...bearer(owner))
      .expect(409);
    const still = await detail(day);
    expect(still.used).toBe(2);
    expect(still.waiting.map((w) => w.petName)).toEqual(['Zeca']);
    void d;
  });

  it('reserva fixa: repete toda semana, aparece como "Reserva fixa" e liberar um dia não recria o dia', async () => {
    const mel = await pet('Marina Costa', 'Mel');
    const start = addDays(today, 1);
    const r = (await reserve({ petId: mel, day: start, repeat: 'semana' }).expect(201))
      .body as ReserveResult;
    expect(r.reserved.length).toBeGreaterThanOrEqual(8);
    expect(r.reserved[1]).toBe(addDays(start, 7));
    const second = await detail(addDays(start, 7));
    expect(second.rows.find((x) => x.petName === 'Mel')).toMatchObject({ fixed: true });
    expect(second.rows.find((x) => x.petName === 'Mel')!.kind).toMatch(/^Reserva fixa: /);

    const row = second.rows.find((x) => x.petName === 'Mel')!;
    await http()
      .post('/v1/creche/vagas/liberar')
      .set(...bearer(owner))
      .send({ appointmentId: row.appointmentId })
      .expect(201);
    await week(addDays(start, 7)); // a leitura da semana mantém as fixas em dia
    expect((await detail(addDays(start, 7))).rows.some((x) => x.petName === 'Mel')).toBe(false);
    expect((await detail(addDays(start, 14))).rows.some((x) => x.petName === 'Mel')).toBe(true);
  });

  describe('PET-182#3: liberar vaga cria a reserva do primeiro da fila', () => {
    const release = (appointmentId: string, notify = false) =>
      http()
        .post('/v1/creche/vagas/liberar')
        .set(...bearer(owner))
        .send({ appointmentId, notify });
    const wait = (petId: string, day: string) =>
      http()
        .post('/v1/creche/vagas/espera')
        .set(...bearer(owner))
        .send({ petId, day });
    const entryOf = async (petId: string, day: string) => {
      const [e] = await ctx.prisma.waitlistEntry.findMany({ where: { petId, day } });
      return e!;
    };
    const bath = async (petId: string, clientId: string, day: string): Promise<void> => {
      const svc = (
        await http()
          .post('/v1/products')
          .set(...bearer(owner))
          .send({
            category: 'servico',
            name: `Banho ${petId.slice(0, 4)}`,
            price: 5000,
            cost: 0,
            stock: null,
            durationMinutes: 60,
          })
          .expect(201)
      ).body.id;
      const emp = (
        await http()
          .post('/v1/employees')
          .set(...bearer(owner))
          .send({ name: 'Caio', role: 'banho' })
          .expect(201)
      ).body.id;
      await http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId,
          petId,
          serviceId: svc,
          employeeId: emp,
          startsAt: `${day}T13:00:00.000Z`,
        })
        .expect(201);
    };
    const clientOf = async (petId: string): Promise<string> =>
      (await ctx.prisma.pet.findUniqueOrThrow({ where: { id: petId } })).clientId;

    it('fila Mel (já tem diária), Thor e Luna (só banho): reserva só para Thor e Mel sai sem duplicata', async () => {
      const day = addDays(today, 20);
      const a = await pet('Tutor A1', 'Rex');
      const mel = await pet('Tutor Mel', 'Mel');
      const thor = await pet('Tutor Thor', 'Thor2');
      const luna = await pet('Tutor Luna', 'Luna2');
      await reserve({ petId: a, day }).expect(201);
      await reserve({ petId: mel, day }).expect(201);
      await bath(luna, await clientOf(luna), day); // só banho: pode esperar
      await wait(thor, day).expect(201);
      await wait(luna, day).expect(201);
      // Mel está na fila e ganhou diária antes (caso de corrida): entra primeiro na ordem.
      const melClient = await ctx.prisma.client.findFirstOrThrow({
        where: { id: await clientOf(mel) },
      });
      await ctx.prisma.waitlistEntry.create({
        data: {
          shopId: melClient.shopId,
          clientId: melClient.id,
          petId: mel,
          day,
          arrivalTime: '08:00',
          createdAt: new Date('2020-01-01T00:00:00Z'),
        },
      });
      const before = await detail(day);
      expect(before.used).toBe(2);
      const rex = before.rows.find((r) => r.petName === 'Rex')!;

      await release(rex.appointmentId).expect(201);

      const after = await detail(day);
      expect(after.rows.map((r) => r.petName).sort()).toEqual(['Mel', 'Thor2']);
      expect(after.used).toBe(2);
      expect(after.waiting.map((w) => w.petName)).toEqual(['Luna2']);
      expect((await entryOf(mel, day)).status).toBe('removida');
      expect((await entryOf(thor, day)).status).toBe('reservada');
      const created = await ctx.prisma.appointment.findFirstOrThrow({
        where: { petId: thor, status: 'agendado' },
        include: { service: true },
      });
      expect(created).toMatchObject({ employeeId: null, price: 9500 });
      expect(created.service.name).toBe('Diária');
      expect(created.startsAt.toISOString()).toBe(
        (await ctx.prisma.appointment.findFirstOrThrow({ where: { petId: mel } })).startsAt.toISOString(),
      );
    });

    it('pet com banho no dia entra na espera; pet com diária ativa é barrado', async () => {
      const day = addDays(today, 21);
      const a = await pet('Tutor B1', 'Bolt');
      const b = await pet('Tutor B2', 'Nick');
      await reserve({ petId: a, day }).expect(201);
      await bath(b, await clientOf(b), day);
      await wait(b, day).expect(201);
      const res = await wait(a, day).expect(400);
      expect(res.body.message ?? res.body.error?.message).toMatch(/já tem diária/);
      await reserve({ petId: a, day, waitlist: true }).expect(400);
    });

    it('sem vaga livre ou com a fila vazia, liberar não cria reserva', async () => {
      const day = addDays(today, 24);
      const a = await pet('Tutor C1', 'Kiko');
      const b = await pet('Tutor C2', 'Duda');
      const c = await pet('Tutor C3', 'Mia');
      await reserve({ petId: a, day }).expect(201);
      await reserve({ petId: b, day }).expect(201);
      await wait(c, day).expect(201);
      // O limite do dia cai para 1: ao liberar uma, ainda não sobra vaga. A API recusa limite abaixo
      // das reservas (PET-245), então o caso vem de um dado antigo, gravado direto no banco.
      await http()
        .post('/v1/capacity/exceptions')
        .set(...bearer(owner))
        .send({ day, daycareCapacity: 1 })
        .expect(409);
      await ctx.prisma.capacityException.create({
        data: {
          shopId: (await ctx.prisma.client.findFirstOrThrow({ where: { pets: { some: { id: a } } } })).shopId,
          day: new Date(`${day}T00:00:00Z`),
          daycareCapacity: 1,
        },
      });
      const rows = (await detail(day)).rows;
      await release(rows[0]!.appointmentId).expect(201);
      const mid = await detail(day);
      expect(mid.rows).toHaveLength(1);
      expect(mid.waiting.map((w) => w.petName)).toEqual(['Mia']);
      expect(await ctx.prisma.appointment.count({ where: { petId: c } })).toBe(0);
      // Fila vazia: nada a criar.
      await http()
        .delete(`/v1/creche/vagas/espera/${mid.waiting[0]!.id}`)
        .set(...bearer(owner))
        .expect(200);
      await release(mid.rows[0]!.appointmentId).expect(201);
      const end = await detail(day);
      expect(end.rows).toHaveLength(0);
      expect(end.waiting).toEqual([]);
    });

    it('todos da fila já têm diária: nenhuma reserva nova e a vaga fica livre', async () => {
      const day = addDays(today, 23);
      const a = await pet('Tutor D1', 'Atlas');
      const b = await pet('Tutor D2', 'Zoe');
      await reserve({ petId: a, day }).expect(201);
      await reserve({ petId: b, day }).expect(201);
      const zoeClient = await ctx.prisma.client.findFirstOrThrow({
        where: { id: await clientOf(b) },
      });
      await ctx.prisma.waitlistEntry.create({
        data: {
          shopId: zoeClient.shopId,
          clientId: zoeClient.id,
          petId: b,
          day,
          arrivalTime: '08:00',
        },
      });
      const atlas = (await detail(day)).rows.find((r) => r.petName === 'Atlas')!;
      await release(atlas.appointmentId).expect(201);
      const after = await detail(day);
      expect(after.rows.map((r) => r.petName)).toEqual(['Zoe']);
      expect(after.used).toBe(1);
      expect(after.situation).toBe('aberta');
      expect(after.waiting).toEqual([]);
      expect(await ctx.prisma.appointment.count({ where: { petId: b } })).toBe(1);
    });
  });

  it('dia fechado no calendário não aceita reserva; dia passado e pet de outra loja também não', async () => {
    const day = addDays(today, 5);
    await http()
      .post('/v1/calendario')
      .set(...bearer(owner))
      .send({ kind: 'sem_creche', startDay: day, description: 'Dedetização' })
      .expect(201);
    const w = await week(day);
    expect(w.days[0]).toMatchObject({ situation: 'fechada' });
    const p = await pet('Elisa Prado', 'Pingo');
    await reserve({ petId: p, day }).expect(400);
    await reserve({ petId: p, day: addDays(today, -1) }).expect(400);
    const other = await signup(ctx);
    await http()
      .post('/v1/creche/vagas/reservar')
      .set(...bearer(other))
      .send({ petId: p, day: addDays(today, 6) })
      .expect(404);
  });
});

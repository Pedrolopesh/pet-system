import type { AuthResponse, Hoje } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let other: AuthResponse;
let diaria: string;
let today: string;

const post = (who: AuthResponse, path: string, body: Record<string, unknown>) =>
  ctx
    .http()
    .post(`/v1/creche/${path}`)
    .set(...bearer(who))
    .send(body);

const hoje = async (who = owner): Promise<Hoje> =>
  (
    await ctx
      .http()
      .get('/v1/creche/hoje')
      .set(...bearer(who))
      .expect(200)
  ).body;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  other = await signup(ctx);
  diaria = await ctx
    .http()
    .post('/v1/products')
    .set(...bearer(owner))
    .send({
      category: 'servico',
      cost: 0,
      stock: null,
      durationMinutes: 540,
      name: 'Diária',
      price: 9500,
      billingType: 'diaria',
      serviceLine: 'creche',
      occupiesSlot: true,
    })
    .expect(201)
    .then((r) => r.body.id as string);
  await ctx
    .http()
    .patch('/v1/capacity/settings')
    .set(...bearer(owner))
    .send({ daycareCapacity: 50 })
    .expect(200);
  today = (await hoje()).today;
});
afterAll(async () => ctx.app.close());

const client = async (name: string, pet: string) => {
  const c = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name, pets: [{ name: pet, species: 'cao' }] })
    .expect(201);
  return { client: c.body.id as string, pet: c.body.pets[0].id as string };
};

const reserve = async (c: { client: string; pet: string }, hour = 9) =>
  (
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({
        clientId: c.client,
        petId: c.pet,
        serviceId: diaria,
        employeeId: null,
        startsAt: `${today}T${String(hour).padStart(2, '0')}:00:00-03:00`,
      })
      .expect(201)
  ).body.id as string;

const enterBody = (c: { pet: string }, id: string, extra: Record<string, unknown> = {}) => ({
  petId: c.pet,
  appointmentId: id,
  bringer: { kind: 'tutor', name: 'Tutor' },
  billing: 'avulsa',
  ...extra,
});

describe('Hoje: quadro do dia (PET-119)', () => {
  it('entrada, pronto e saída movem o pet de coluna, com a hora de cada passo', async () => {
    const mel = await client('Marina Costa', 'Mel');
    const id = await reserve(mel);
    let h = await hoje();
    expect(h.arrivals.map((p) => p.petName)).toEqual(['Mel']);

    await post(owner, 'entrada', enterBody(mel, id, { belongings: '2 guias e ração' })).expect(201);
    h = await hoje();
    expect(h.arrivals).toHaveLength(0);
    expect(h.present[0]).toMatchObject({ petName: 'Mel', belongings: '2 guias e ração' });
    expect(h.present[0]!.arrivedAt).toMatch(/^\d\d:\d\d$/);
    expect(h.present[0]!.readyAt).toBeNull();

    await post(owner, 'pronto', { appointmentId: id }).expect(201);
    await post(owner, 'pronto', { appointmentId: id }).expect(400);
    h = await hoje();
    expect(h.present).toHaveLength(0);
    expect(h.ready[0]).toMatchObject({ petName: 'Mel' });
    expect(h.ready[0]!.readyAt).toMatch(/^\d\d:\d\d$/);
    expect(h.inside).toBe(1);

    await post(owner, 'saida', {
      appointmentId: id,
      pickup: { kind: 'tutor', name: 'Marina Costa' },
    }).expect(201);
    h = await hoje();
    expect(h.ready).toHaveLength(0);
    expect(h.departed[0]).toMatchObject({ petName: 'Mel' });
    expect(h.departed[0]!.departedAt).toMatch(/^\d\d:\d\d$/);
    expect(h.left).toBe(1);
  });

  it('desfazer volta um passo por vez e a entrada devolve o pet para "a caminho"', async () => {
    const rex = await client('Paulo Dias', 'Rex');
    const id = await reserve(rex, 10);
    await post(owner, 'desfazer', { appointmentId: id, step: 'entrada' }).expect(400);
    await post(owner, 'entrada', enterBody(rex, id)).expect(201);
    await post(owner, 'pronto', { appointmentId: id }).expect(201);
    // a entrada só volta depois do pronto
    await post(owner, 'desfazer', { appointmentId: id, step: 'entrada' }).expect(400);
    await post(owner, 'desfazer', { appointmentId: id, step: 'pronto' }).expect(201);
    let h = await hoje();
    expect(h.present.map((p) => p.petName)).toContain('Rex');

    await post(owner, 'saida', { appointmentId: id, pickup: { kind: 'tutor', name: 'Paulo' } }).expect(201);
    await post(owner, 'desfazer', { appointmentId: id, step: 'saida' }).expect(201);
    h = await hoje();
    expect(h.departed.map((p) => p.petName)).not.toContain('Rex');
    expect(h.present.map((p) => p.petName)).toContain('Rex');

    await post(owner, 'desfazer', { appointmentId: id, step: 'entrada' }).expect(201);
    h = await hoje();
    expect(h.arrivals.map((p) => p.petName)).toContain('Rex');
    expect(h.present.map((p) => p.petName)).not.toContain('Rex');
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'agendado', arrivedAt: null, belongings: '' });
  });

  it('quem chegou nunca aparece em "a caminho"', async () => {
    const bia = await client('Rita Melo', 'Bia');
    const id = await reserve(bia, 11);
    await post(owner, 'entrada', enterBody(bia, id)).expect(201);
    const h = await hoje();
    const names = (list: Hoje['arrivals']) => list.map((p) => p.petName);
    expect(names(h.arrivals)).not.toContain('Bia');
    expect([...names(h.present), ...names(h.ready), ...names(h.departed)]).toContain('Bia');
  });

  it('uma creche nunca vê nem mexe no pet de outra', async () => {
    const lola = await client('Carla Reis', 'Lola');
    const id = await reserve(lola, 12);
    await post(owner, 'entrada', enterBody(lola, id)).expect(201);
    const h = await hoje(other);
    const all = [...h.arrivals, ...h.present, ...h.ready, ...h.departed].map((p) => p.petName);
    expect(all).not.toContain('Lola');
    await post(other, 'pronto', { appointmentId: id }).expect(404);
    await post(other, 'desfazer', { appointmentId: id, step: 'entrada' }).expect(404);
    await post(other, `termo/${lola.pet}`, { signedOn: '2026-12-02' }).expect(404);
  });

  it('termo assinado entra na ficha e pode ser apagado', async () => {
    const nina = await client('Ana Lima', 'Nina');
    const id = await reserve(nina, 13);
    await post(owner, `termo/${nina.pet}`, { signedOn: '2026-12-02' }).expect(201);
    let h = await hoje();
    expect(h.arrivals.find((p) => p.petName === 'Nina')).toMatchObject({ termSignedOn: '2026-12-02' });
    await post(owner, `termo/${nina.pet}`, { signedOn: null }).expect(201);
    h = await hoje();
    expect(h.arrivals.find((p) => p.petName === 'Nina')!.termSignedOn).toBeNull();
    expect(id).toBeTruthy();
  });

  it('próximos dias trazem 7 dias com creche e hotel reais', async () => {
    const h = await hoje();
    expect(h.nextDays).toHaveLength(7);
    expect(h.nextDays[0]!.day > h.today).toBe(true);
    expect(h.nextDays[0]!.daycare).toEqual({ used: 0, limit: 50 });
  });

  it('vacina vencida: por padrão recebe com motivo; o dono pode trocar para bloquear', async () => {
    const fred = await client('Davi Prado', 'Fred');
    await ctx.prisma.vaccination.create({
      data: {
        shopId: owner.shop.id,
        petId: fred.pet,
        vaccine: 'Antirrábica',
        appliedAt: new Date('2025-01-01'),
        nextDoseAt: new Date('2026-01-01'),
      },
    });
    const id = await reserve(fred, 8);
    expect((await hoje()).vaccinesToRenew.names).toContain('Fred');
    const vaccine = { action: 'entrar', reason: '' };
    await post(owner, 'entrada', enterBody(fred, id, { vaccine })).expect(400);

    await ctx
      .http()
      .patch('/v1/account/rules')
      .set(...bearer(owner))
      .send({ blockExpiredVaccine: true })
      .expect(200);
    await post(
      owner,
      'entrada',
      enterBody(fred, id, { vaccine: { action: 'entrar', reason: 'Mostrou a carteira' } }),
    ).expect(409);

    await ctx
      .http()
      .patch('/v1/account/rules')
      .set(...bearer(owner))
      .send({ blockExpiredVaccine: false })
      .expect(200);
    await post(
      owner,
      'entrada',
      enterBody(fred, id, { vaccine: { action: 'entrar', reason: 'Mostrou a carteira' } }),
    ).expect(201);
    const h = await hoje();
    expect(h.present.find((p) => p.petName === 'Fred')).toMatchObject({
      vaccineOverride: 'Mostrou a carteira',
    });
  });

  it('vacina vencida: "carteira conferida" não libera sozinha, com a regra ligada ou desligada', async () => {
    const zeca = await client('Eva Souza', 'Zeca');
    await ctx.prisma.vaccination.create({
      data: {
        shopId: owner.shop.id,
        petId: zeca.pet,
        vaccine: 'V10',
        appliedAt: new Date('2025-01-01'),
        nextDoseAt: new Date('2026-01-01'),
      },
    });
    const id = await reserve(zeca, 7);
    // desligada: exige o motivo, como "entrar"
    await post(
      owner,
      'entrada',
      enterBody(zeca, id, { vaccine: { action: 'conferida', reason: '' } }),
    ).expect(400);
    const rules = (blockExpiredVaccine: boolean) =>
      ctx
        .http()
        .patch('/v1/account/rules')
        .set(...bearer(owner))
        .send({ blockExpiredVaccine })
        .expect(200);
    await rules(true);
    // ligada: recusa mesmo com motivo
    await post(
      owner,
      'entrada',
      enterBody(zeca, id, { vaccine: { action: 'conferida', reason: 'Mostrou a carteira' } }),
    ).expect(409);
    await rules(false);
    await post(
      owner,
      'entrada',
      enterBody(zeca, id, { vaccine: { action: 'conferida', reason: 'Mostrou a carteira' } }),
    ).expect(201);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.vaccineOverride).toBe('Mostrou a carteira');
  });

  it('hóspede do hotel que entrou ontem continua na casa e pode sair hoje', async () => {
    const hotel = await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        category: 'servico',
        cost: 0,
        stock: null,
        durationMinutes: 720,
        name: 'Hotel',
        price: 12000,
        billingType: 'diaria',
        serviceLine: 'hospedagem',
        occupiesSlot: true,
      })
      .expect(201)
      .then((r) => r.body.id as string);
    const mimi = await client('Lia Prado', 'Mimi');
    const ontem = new Date(ctx.clock.now().getTime() - 26 * 3_600_000);
    const row = await ctx.prisma.appointment.create({
      data: {
        shopId: owner.shop.id,
        clientId: mimi.client,
        petId: mimi.pet,
        serviceId: hotel,
        startsAt: ontem,
        endsAt: new Date(ctx.clock.now().getTime() + 48 * 3_600_000),
        price: 12000,
        status: 'em_atendimento',
        arrivedAt: ontem,
      },
    });
    let h = await hoje();
    expect(h.present.map((p) => p.petName)).toContain('Mimi');
    const hit = (
      await ctx
        .http()
        .get('/v1/creche/busca?q=Mimi')
        .set(...bearer(owner))
        .expect(200)
    ).body;
    expect(hit[0]).toMatchObject({ state: 'na_creche', appointmentId: row.id });
    await post(owner, 'pronto', { appointmentId: row.id }).expect(201);
    await post(owner, 'saida', {
      appointmentId: row.id,
      pickup: { kind: 'tutor', name: 'Lia Prado' },
    }).expect(201);
    h = await hoje();
    expect(h.departed.map((p) => p.petName)).toContain('Mimi');
  });

  it('quem a Agenda avançou de status nunca fica em "a caminho"', async () => {
    const tom = await client('Nico Reis', 'Tom');
    const id = await reserve(tom, 14);
    const status = (s: string) =>
      ctx
        .http()
        .post(`/v1/appointments/${id}/status`)
        .set(...bearer(owner))
        .send({ status: s });
    await status('em_atendimento').expect(201);
    let h = await hoje();
    expect(h.arrivals.map((p) => p.petName)).not.toContain('Tom');
    expect(h.present.find((p) => p.petName === 'Tom')?.arrivedAt).toMatch(/^\d\d:\d\d$/);
    await status('pronto').expect(201);
    h = await hoje();
    expect(h.ready.map((p) => p.petName)).toContain('Tom');
    await status('concluido').expect(201);
    h = await hoje();
    expect(h.arrivals.map((p) => p.petName)).not.toContain('Tom');
    expect(h.departed.map((p) => p.petName)).toContain('Tom');
  });

  it('cobrar no caixa não é sair: o pet segue na casa e a saída ainda vale', async () => {
    const mel = await client('Vera Lima', 'Mel2');
    const id = await reserve(mel, 16);
    await post(owner, 'entrada', enterBody(mel, id)).expect(201);
    // o que o caixa grava: atendimento concluído, sem saída
    await ctx.prisma.appointment.update({ where: { id }, data: { status: 'concluido' } });
    let h = await hoje();
    expect(h.present.map((p) => p.petName)).toContain('Mel2');
    expect(h.departed.map((p) => p.petName)).not.toContain('Mel2');
    await post(owner, 'pronto', { appointmentId: id }).expect(201);
    h = await hoje();
    expect(h.ready.map((p) => p.petName)).toContain('Mel2');
    await post(owner, 'saida', {
      appointmentId: id,
      pickup: { kind: 'tutor', name: 'Vera Lima' },
    }).expect(201);
    h = await hoje();
    expect(h.departed.find((p) => p.petName === 'Mel2')?.departedAt).toMatch(/^\d\d:\d\d$/);
    await post(owner, 'desfazer', { appointmentId: id, step: 'saida' }).expect(201);
  });

  it('visita antiga sem saída não volta ao quadro e não atrapalha a entrada de hoje', async () => {
    const rex = await client('Caio Neto', 'Rexinho');
    const now = ctx.clock.now().getTime();
    const old = new Date(now - 5 * 24 * 3_600_000);
    const base = {
      shopId: owner.shop.id,
      clientId: rex.client,
      petId: rex.pet,
      serviceId: diaria,
      price: 9500,
      startsAt: old,
      endsAt: new Date(old.getTime() + 9 * 3_600_000),
      arrivedAt: old,
    };
    // paga no caixa há cinco dias, sem saída gravada
    await ctx.prisma.appointment.create({ data: { ...base, status: 'concluido' } });
    // saída esquecida há quatro dias: segue visível, para a recepção registrar a saída
    const forgot = await client('Caio Neto', 'Esquecido');
    const lost = await ctx.prisma.appointment.create({
      data: { ...base, clientId: forgot.client, petId: forgot.pet, status: 'em_atendimento' },
    });
    const id = await reserve(rex, 17);
    const h = await hoje();
    const all = [...h.arrivals, ...h.present, ...h.ready, ...h.departed];
    expect(all.filter((p) => p.petName === 'Rexinho')).toHaveLength(1);
    expect(h.arrivals.map((p) => p.petName)).toContain('Rexinho');
    expect(h.present.map((p) => p.appointmentId)).toContain(lost.id);
    const prep = (
      await ctx
        .http()
        .get(`/v1/creche/entrada/${rex.pet}`)
        .set(...bearer(owner))
        .expect(200)
    ).body;
    expect(prep.appointmentId).toBe(id);
    await post(owner, 'entrada', enterBody(rex, prep.appointmentId)).expect(201);
    await post(owner, 'saida', {
      appointmentId: lost.id,
      pickup: { kind: 'tutor', name: 'Caio Neto' },
    }).expect(201);
  });

  it('desfazer "pronto" marcado pela Agenda tira o pet da coluna', async () => {
    const pipa = await client('Ana Luz', 'Pipa');
    const id = await reserve(pipa, 18);
    const status = (s: string) =>
      ctx
        .http()
        .post(`/v1/appointments/${id}/status`)
        .set(...bearer(owner))
        .send({ status: s });
    await status('em_atendimento').expect(201);
    await status('pronto').expect(201);
    let h = await hoje();
    expect(h.ready.map((p) => p.petName)).toContain('Pipa');
    await post(owner, 'desfazer', { appointmentId: id, step: 'pronto' }).expect(201);
    h = await hoje();
    expect(h.present.map((p) => p.petName)).toContain('Pipa');
    expect(h.ready.map((p) => p.petName)).not.toContain('Pipa');
  });

  it('a Agenda não dá entrada a pet com vacina vencida, com a regra ligada ou desligada', async () => {
    const fred = await client('Lia Reis', 'Fredinho');
    await ctx.prisma.vaccination.create({
      data: {
        shopId: owner.shop.id,
        petId: fred.pet,
        vaccine: 'V10',
        appliedAt: new Date('2025-01-01'),
        nextDoseAt: new Date('2026-01-01'),
      },
    });
    const id = await reserve(fred, 19);
    // a mesma fonte das etiquetas: o pet vencido está em "Vacinas para renovar", com a data
    const renew = (await hoje()).vaccinesToRenew;
    expect(renew.items?.find((i) => i.name === 'Fredinho')?.text).toBe('V10 venceu em 01/01');
    for (const blockExpiredVaccine of [true, false]) {
      await ctx
        .http()
        .patch('/v1/account/rules')
        .set(...bearer(owner))
        .send({ blockExpiredVaccine })
        .expect(200);
      await ctx
        .http()
        .post(`/v1/appointments/${id}/status`)
        .set(...bearer(owner))
        .send({ status: 'em_atendimento' })
        .expect(409);
    }
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.arrivedAt).toBeNull();
    // em Hoje, com o motivo, entra
    await post(
      owner,
      'entrada',
      enterBody(fred, id, { vaccine: { action: 'conferida', reason: 'Mostrou a carteira' } }),
    ).expect(201);
  });

  it('banho avulso aparece como "Só banho", com os mesmos passos e sem contar na lotação', async () => {
    const banho = await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        category: 'servico',
        cost: 0,
        stock: null,
        durationMinutes: 60,
        name: 'Banho',
        price: 5000,
        performerRole: 'banho',
      })
      .expect(201)
      .then((r) => r.body.id as string);
    const luna = await client('Bea Cruz', 'Luna');
    const before = await hoje();
    const id = (
      await ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId: luna.client,
          petId: luna.pet,
          serviceId: banho,
          employeeId: null,
          startsAt: `${today}T12:45:00-03:00`,
        })
        .expect(201)
    ).body.id as string;
    let h = await hoje();
    expect(h.arrivals.find((p) => p.petName === 'Luna')).toMatchObject({ line: 'banho' });
    expect(h.expected).toBe(before.expected);
    await post(owner, 'entrada', enterBody(luna, id)).expect(201);
    await post(owner, 'pronto', { appointmentId: id }).expect(201);
    h = await hoje();
    expect(h.ready.find((p) => p.petName === 'Luna')).toMatchObject({ line: 'banho' });
    expect(h.inside).toBe(before.inside);
    await post(owner, 'saida', {
      appointmentId: id,
      pickup: { kind: 'tutor', name: 'Bea Cruz' },
    }).expect(201);
    h = await hoje();
    expect(h.departed.find((p) => p.petName === 'Luna')).toMatchObject({ line: 'banho' });
    expect(h.left).toBe(before.left);
  });

  const bathProduct = async () =>
    ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        category: 'servico',
        cost: 0,
        stock: null,
        durationMinutes: 60,
        name: 'Banho extra',
        price: 5000,
        performerRole: 'banho',
      })
      .expect(201)
      .then((r) => r.body.id as string);

  const book = async (c: { client: string; pet: string }, serviceId: string, hhmm: string) =>
    (
      await ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({
          clientId: c.client,
          petId: c.pet,
          serviceId,
          employeeId: null,
          startsAt: `${today}T${hhmm}:00-03:00`,
        })
        .expect(201)
    ).body.id as string;

  it('creche e banho do mesmo pet: uma etiqueta só, com o banho como informação', async () => {
    const banho = await bathProduct();
    const paco = await client('Dora Pires', 'Paçoca');
    const bath = await book(paco, banho, '08:00');
    const creche = await reserve(paco, 9);
    let h = await hoje();
    expect([...h.arrivals, ...h.present, ...h.ready, ...h.departed].filter((p) => p.petName === 'Paçoca'))
      .toHaveLength(1);
    expect(h.arrivals.find((p) => p.petName === 'Paçoca')).toMatchObject({
      appointmentId: creche,
      line: 'creche',
      bath: '08:00',
    });
    const prep = async (q = '') =>
      (
        await ctx
          .http()
          .get(`/v1/creche/entrada/${paco.pet}${q}`)
          .set(...bearer(owner))
          .expect(200)
      ).body;
    // sem a etiqueta, creche vem antes do banho; com ela, vale o que foi tocado
    expect((await prep()).appointmentId).toBe(creche);
    expect((await prep(`?appointmentId=${bath}`)).appointmentId).toBe(bath);
    await post(owner, 'entrada', enterBody(paco, creche)).expect(201);
    h = await hoje();
    expect(h.arrivals.map((p) => p.petName)).not.toContain('Paçoca');
    expect(h.present.filter((p) => p.petName === 'Paçoca')).toHaveLength(1);
  });

  it('banho iniciado pela Agenda tem hora de entrada e dá saída pela gaveta', async () => {
    const banho = await bathProduct();
    const nina = await client('Eli Sá', 'Ninoca');
    const id = await book(nina, banho, '11:00');
    await ctx
      .http()
      .post(`/v1/appointments/${id}/status`)
      .set(...bearer(owner))
      .send({ status: 'em_atendimento' })
      .expect(201);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.arrivedAt).not.toBeNull();
    // A Agenda grava a hora com o relógio real e a API do teste usa um relógio fixo: põe a
    // entrada uma hora antes do "agora" do teste para a saída fazer sentido.
    await ctx.prisma.appointment.update({
      where: { id },
      data: { arrivedAt: new Date(ctx.clock.now().getTime() - 3_600_000) },
    });
    await ctx
      .http()
      .get(`/v1/creche/saida/${id}`)
      .set(...bearer(owner))
      .expect(200);
    await post(owner, 'saida', {
      appointmentId: id,
      pickup: { kind: 'tutor', name: 'Eli Sá' },
    }).expect(201);
    const h = await hoje();
    expect(h.departed.find((p) => p.petName === 'Ninoca')?.departedAt).toMatch(/^\d\d:\d\d$/);
  });

  it('hóspede que entrou ontem não perde a estadia ao desfazer a entrada', async () => {
    const mimi = await client('Gil Rocha', 'Mimosa');
    const ontem = new Date(ctx.clock.now().getTime() - 26 * 3_600_000);
    const row = await ctx.prisma.appointment.create({
      data: {
        shopId: owner.shop.id,
        clientId: mimi.client,
        petId: mimi.pet,
        serviceId: diaria,
        startsAt: ontem,
        endsAt: new Date(ctx.clock.now().getTime() + 24 * 3_600_000),
        price: 12000,
        status: 'em_atendimento',
        arrivedAt: ontem,
      },
    });
    let h = await hoje();
    expect(h.present.find((p) => p.petName === 'Mimosa')).toMatchObject({ carriedOver: true });
    await post(owner, 'desfazer', { appointmentId: row.id, step: 'entrada' }).expect(400);
    h = await hoje();
    expect(h.present.map((p) => p.petName)).toContain('Mimosa');
    const after = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id: row.id } });
    expect(after).toMatchObject({ status: 'em_atendimento' });
    expect(after.arrivedAt).not.toBeNull();
  });

  it('pedidos simultâneos: marcar pronto e desfazer a entrada deixam o registro coerente', async () => {
    const zu = await client('Hugo Melo', 'Zuzu');
    const id = await reserve(zu, 20);
    await post(owner, 'entrada', enterBody(zu, id)).expect(201);
    const [a, b] = await Promise.all([
      post(owner, 'pronto', { appointmentId: id }),
      post(owner, 'desfazer', { appointmentId: id, step: 'entrada' }),
    ]);
    expect([a.status, b.status].filter((s) => s === 201).length).toBeGreaterThanOrEqual(1);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    // nunca "agendado" com pronto ou entrada preenchidos
    if (row.status === 'agendado') {
      expect(row.readyAt).toBeNull();
      expect(row.arrivedAt).toBeNull();
    } else {
      expect(row.arrivedAt).not.toBeNull();
    }
  });

  it('pedidos simultâneos: desfazer a entrada e dar a saída não deixam o registro torto', async () => {
    const lu = await client('Rui Alves', 'Lu');
    const id = await reserve(lu, 15);
    await post(owner, 'entrada', enterBody(lu, id)).expect(201);
    const [a, b] = await Promise.all([
      post(owner, 'desfazer', { appointmentId: id, step: 'entrada' }),
      post(owner, 'saida', { appointmentId: id, pickup: { kind: 'tutor', name: 'Rui' } }),
    ]);
    // no máximo um dos dois vence; o outro recebe erro, nunca os dois 201
    expect([a.status, b.status].filter((s) => s === 201).length).toBeLessThanOrEqual(1);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    // nunca "sem entrada e com saída" ao mesmo tempo
    expect(row.arrivedAt === null && row.departedAt !== null).toBe(false);
  });
});

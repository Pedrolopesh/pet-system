import type { AuthResponse, EntryResult, ExitPrep, Hoje } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let diaria: string;
let pacote: string;
let today: string;
let employee: string;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  const svc = (body: Record<string, unknown>) =>
    ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ category: 'servico', cost: 0, stock: null, durationMinutes: 540, ...body })
      .expect(201)
      .then((r) => r.body.id as string);
  diaria = await svc({
    name: 'Diária',
    price: 9500,
    billingType: 'diaria',
    serviceLine: 'creche',
    occupiesSlot: true,
  });
  pacote = await svc({
    name: 'Pacote 4 diárias',
    price: 30000,
    billingType: 'pacote',
    serviceLine: 'creche',
    packageDays: 4,
    validityDays: 60,
  });
  employee = (
    await ctx
      .http()
      .post('/v1/employees')
      .set(...bearer(owner))
      .send({ name: 'Caio', role: 'cuidador' })
      .expect(201)
  ).body.id;
  await ctx
    .http()
    .patch('/v1/capacity/settings')
    .set(...bearer(owner))
    .send({ daycareCapacity: 2 })
    .expect(200);
  today = (await hoje()).today;
});
afterAll(async () => ctx.app.close());

const hoje = async (): Promise<Hoje> =>
  (
    await ctx
      .http()
      .get('/v1/creche/hoje')
      .set(...bearer(owner))
      .expect(200)
  ).body;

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

const enter = (body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/creche/entrada')
    .set(...bearer(owner))
    .send(body);

const leave = (body: Record<string, unknown>) =>
  ctx
    .http()
    .post('/v1/creche/saida')
    .set(...bearer(owner))
    .send(body);

describe('Hoje na creche: dia escolhido e espécie (PET-126)', () => {
  it('sem o dia vale hoje; com o dia de hoje, igual; outro dia não é hoje', async () => {
    const h = await hoje();
    expect(h.isToday).toBe(true);
    const same = await ctx
      .http()
      .get(`/v1/creche/hoje?dia=${today}`)
      .set(...bearer(owner))
      .expect(200);
    expect((same.body as Hoje).isToday).toBe(true);
    const other = await ctx
      .http()
      .get('/v1/creche/hoje?dia=2020-01-10')
      .set(...bearer(owner))
      .expect(200);
    expect((other.body as Hoje).today).toBe('2020-01-10');
    expect((other.body as Hoje).isToday).toBe(false);
  });

  it('dia fora do formato é recusado', async () => {
    await ctx
      .http()
      .get('/v1/creche/hoje?dia=ontem')
      .set(...bearer(owner))
      .expect(400);
  });
});

describe('Hoje na creche: entrada e saída (PET-23)', () => {
  it('entrada: o pet esperado vai para "na creche" e a saída o tira de lá', async () => {
    const mel = await client('Marina Costa', 'Mel');
    const id = await reserve(mel);
    let h = await hoje();
    expect(h.arrivals.map((p) => p.petName)).toEqual(['Mel']);
    expect(h.inside).toBe(0);

    const prep = (
      await ctx
        .http()
        .get(`/v1/creche/entrada/${mel.pet}`)
        .set(...bearer(owner))
        .expect(200)
    ).body;
    expect(prep).toMatchObject({
      reserved: true,
      appointmentId: id,
      bringers: [{ kind: 'tutor', name: 'Marina Costa' }],
    });

    const res = (
      await enter({
        petId: mel.pet,
        appointmentId: id,
        bringer: { kind: 'tutor', name: 'Marina Costa' },
        billing: 'avulsa',
      }).expect(201)
    ).body as EntryResult;
    expect(res).toMatchObject({ appointmentId: id, received: true });
    await enter({
      petId: mel.pet,
      appointmentId: id,
      bringer: { kind: 'tutor', name: 'Marina Costa' },
    }).expect(409);

    h = await hoje();
    expect(h.inside).toBe(1);
    expect(h.arrivals).toHaveLength(0);
    expect(h.present[0]).toMatchObject({ petName: 'Mel', balance: 'Avulsa' });
    expect(h.slots).toEqual({ used: 1, limit: 2 });

    const out = (
      await ctx
        .http()
        .get(`/v1/creche/saida/${id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as ExitPrep;
    expect(out.arrivedBy).toBe('Marina Costa');
    await leave({ appointmentId: id, pickup: { kind: 'tutor', name: 'Marina Costa' } }).expect(201);
    await leave({ appointmentId: id, pickup: { kind: 'tutor', name: 'Marina Costa' } }).expect(400);
    h = await hoje();
    expect(h.inside).toBe(0);
    expect(h.left).toBe(1);
  });

  it('a entrada baixa o pacote na hora e a saída não baixa de novo', async () => {
    const luna = await client('Ana Beatriz', 'Luna');
    await ctx
      .http()
      .post('/v1/sales')
      .set(...bearer(owner))
      .send({
        clientId: luna.client,
        petId: luna.pet,
        employeeId: employee,
        payment: 'pix',
        items: [{ productId: pacote, qty: 1 }],
      })
      .expect(201);
    const id = await reserve(luna, 10);
    const res = (
      await enter({
        petId: luna.pet,
        appointmentId: id,
        bringer: { kind: 'tutor', name: 'Ana Beatriz' },
      }).expect(201)
    ).body as EntryResult;
    expect(res).toMatchObject({ balanceBefore: 4, balanceAfter: 3 });
    await leave({ appointmentId: id, pickup: { kind: 'tutor', name: 'Ana Beatriz' } }).expect(201);
    const bal = (
      await ctx
        .http()
        .get(`/v1/packages/pets/${luna.pet}/balance`)
        .set(...bearer(owner))
        .expect(200)
    ).body;
    expect(bal.available).toBe(3);
  });

  it('vacina vencida: sem decisão 409; entrar exige motivo; não receber libera a vaga', async () => {
    const thor = await client('Lucas Andrade', 'Thor');
    await ctx.prisma.vaccination.create({
      data: {
        shopId: owner.shop.id,
        petId: thor.pet,
        vaccine: 'Antirrábica',
        appliedAt: new Date('2025-01-01'),
        nextDoseAt: new Date('2026-01-01'),
      },
    });
    const id = await reserve(thor, 8);
    const h = await hoje();
    expect(h.alert).toMatchObject({ petName: 'Thor' });
    expect(h.vaccineProblems.expired).toBeGreaterThanOrEqual(1);

    const base = {
      petId: thor.pet,
      appointmentId: id,
      bringer: { kind: 'tutor', name: 'Lucas Andrade' },
      billing: 'avulsa',
    };
    await enter(base).expect(409);
    await enter({ ...base, vaccine: { action: 'entrar', reason: '' } }).expect(400);
    const ok = await enter({
      ...base,
      vaccine: { action: 'entrar', reason: 'Mostrou o agendamento' },
    }).expect(201);
    expect(ok.body.received).toBe(true);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.vaccineOverride).toBe('Mostrou o agendamento');

    const bob = await client('Carlos Lima', 'Bob');
    await ctx.prisma.vaccination.create({
      data: {
        shopId: owner.shop.id,
        petId: bob.pet,
        vaccine: 'V10',
        appliedAt: new Date('2025-01-01'),
        nextDoseAt: new Date('2026-02-01'),
      },
    });
    const bobId = await reserve(bob, 11);
    const no = await enter({
      petId: bob.pet,
      appointmentId: bobId,
      bringer: { kind: 'tutor', name: 'Carlos Lima' },
      vaccine: { action: 'nao_receber' },
    }).expect(201);
    expect(no.body.received).toBe(false);
    expect((await ctx.prisma.appointment.findUniqueOrThrow({ where: { id: bobId } })).status).toBe(
      'cancelado',
    );
  });

  it('sem reserva: entra se há vaga e é barrada quando o dia está lotado', async () => {
    await ctx
      .http()
      .patch('/v1/capacity/settings')
      .set(...bearer(owner))
      .send({ daycareCapacity: 4 })
      .expect(200);
    const pingo = await client('Helena Duarte', 'Pingo');
    const ok = await enter({
      petId: pingo.pet,
      bringer: { kind: 'tutor', name: 'Helena Duarte' },
      billing: 'avulsa',
    }).expect(201);
    expect(ok.body.received).toBe(true);
    // Direto no banco: a API recusa limite abaixo das reservas já feitas (PET-245).
    await ctx.prisma.shop.update({ where: { id: owner.shop.id }, data: { daycareCapacity: 1 } });
    const nina = await client('Felipe Ramos', 'Nina');
    const full = await enter({
      petId: nina.pet,
      bringer: { kind: 'tutor', name: 'Felipe Ramos' },
      billing: 'avulsa',
    }).expect(409);
    expect(full.body.code).toBeDefined();
  });

  it('PET-181: entrada sem reserva e sem saldo é registrada com as marcas, sem cobrar nem baixar', async () => {
    await ctx
      .http()
      .patch('/v1/capacity/settings')
      .set(...bearer(owner))
      .send({ daycareCapacity: 30 })
      .expect(200);
    const dia = await client('Rosa Nunes', 'Mel');
    // Já teve pacote e usou tudo: saldo zero, sem reserva hoje.
    await ctx
      .http()
      .post('/v1/sales')
      .set(...bearer(owner))
      .send({
        clientId: dia.client,
        petId: dia.pet,
        employeeId: employee,
        payment: 'pix',
        items: [{ productId: pacote, qty: 1 }],
      })
      .expect(201);
    await ctx.prisma.$executeRaw`UPDATE package_purchases SET days_used = days_bought WHERE pet_id = ${dia.pet}::uuid`;
    const prep = (
      await ctx
        .http()
        .get(`/v1/creche/entrada/${dia.pet}`)
        .set(...bearer(owner))
    ).body;
    expect(prep).toMatchObject({ reserved: false, noBalance: true, balance: null });
    const res = (
      await enter({
        petId: dia.pet,
        bringer: { kind: 'tutor', name: 'Rosa Nunes' },
        billing: 'pacote',
      }).expect(201)
    ).body as EntryResult;
    expect(res.received).toBe(true);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({
      where: { id: res.appointmentId },
    });
    expect(row).toMatchObject({ arrivedNoReservation: true, arrivedNoBalance: true });
    const bal = (
      await ctx
        .http()
        .get(`/v1/packages/pets/${dia.pet}/balance`)
        .set(...bearer(owner))
    ).body;
    expect(bal.available ?? 0).toBe(0);
    const pet = (await hoje()).present.find((p) => p.petId === dia.pet);
    expect(pet).toMatchObject({ noReservation: true, noBalance: true });

    // Pet sem pacote nenhum e com reserva: sem marca e sem aviso 02d.
    const lia = await client('Paulo Reis', 'Lia');
    const id = await reserve(lia, 9);
    const prep2 = (
      await ctx
        .http()
        .get(`/v1/creche/entrada/${lia.pet}`)
        .query({ appointmentId: id })
        .set(...bearer(owner))
    ).body;
    expect(prep2).toMatchObject({ reserved: true, noBalance: false });
    await enter({
      petId: lia.pet,
      appointmentId: id,
      bringer: { kind: 'tutor', name: 'Paulo Reis' },
      billing: 'avulsa',
    }).expect(201);
    expect(await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } })).toMatchObject({
      arrivedNoReservation: false,
      arrivedNoBalance: false,
    });
  });

  it('saída com outra pessoa exige documento e confirmação do tutor por telefone', async () => {
    await ctx
      .http()
      .patch('/v1/capacity/settings')
      .set(...bearer(owner))
      .send({ daycareCapacity: 10 })
      .expect(200);
    const rex = await client('Rafael Lima', 'Rex');
    await ctx.prisma.authorizedPerson.create({
      data: { shopId: owner.shop.id, clientId: rex.client, name: 'Ana Lima' },
    });
    const id = await reserve(rex, 7);
    await enter({
      petId: rex.pet,
      appointmentId: id,
      bringer: { kind: 'autorizado', name: 'Ana Lima' },
      billing: 'avulsa',
    }).expect(201);
    const prep = (
      await ctx
        .http()
        .get(`/v1/creche/saida/${id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as ExitPrep;
    expect(prep.pickups.map((p) => p.name)).toEqual(['Rafael Lima', 'Ana Lima']);
    await leave({ appointmentId: id, pickup: { kind: 'outro', name: 'Joana Lima' } }).expect(400);
    await leave({
      appointmentId: id,
      pickup: { kind: 'outro', name: 'Joana Lima', doc: 'RG 34.882.109-5' },
    }).expect(400);
    await leave({
      appointmentId: id,
      pickup: { kind: 'outro', name: 'Joana Lima', doc: 'RG 34.882.109-5' },
      phoneConfirmed: true,
    }).expect(201);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      departedByKind: 'outro',
      departedByDoc: 'RG 34.882.109-5',
      departurePhoneOk: true,
      status: 'concluido',
    });
  });
});

describe('Hoje na creche: outro dia, van e entrada de reserva futura (PET-126)', () => {
  const shift = (day: string, n: number) => {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const reserveOn = async (c: { client: string; pet: string }, day: string, withTransport = false) =>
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
          startsAt: `${day}T09:00:00-03:00`,
          withTransport,
        })
        .expect(201)
    ).body.id as string;
  const hojeEm = async (dia: string): Promise<Hoje> =>
    (
      await ctx
        .http()
        .get(`/v1/creche/hoje?dia=${dia}`)
        .set(...bearer(owner))
        .expect(200)
    ).body;

  beforeAll(async () => {
    await ctx
      .http()
      .patch('/v1/capacity/settings')
      .set(...bearer(owner))
      .send({ daycareCapacity: 20, transportSeats: 6 })
      .expect(200);
  });

  it('quem está na casa hoje não aparece em ontem nem em amanhã', async () => {
    const zeca = await client('Rita Alves', 'Zeca');
    const id = await reserve(zeca, 8);
    await enter({
      petId: zeca.pet,
      appointmentId: id,
      bringer: { kind: 'tutor', name: 'Rita Alves' },
      billing: 'avulsa',
    }).expect(201);
    expect((await hoje()).present.map((p) => p.petName)).toContain('Zeca');
    for (const dia of [shift(today, -1), shift(today, 1)]) {
      const h = await hojeEm(dia);
      const todos = [...h.arrivals, ...h.present, ...h.ready, ...h.departed].map((p) => p.petName);
      expect(todos).not.toContain('Zeca');
    }
  });

  it('entrada em reserva de amanhã é recusada e a reserva fica intacta', async () => {
    const nina = await client('Bia Souza', 'Nina');
    const amanha = shift(today, 1);
    const id = await reserveOn(nina, amanha);
    expect((await hojeEm(amanha)).arrivals.map((p) => p.petName)).toContain('Nina');
    await enter({
      petId: nina.pet,
      appointmentId: id,
      bringer: { kind: 'tutor', name: 'Bia Souza' },
      billing: 'avulsa',
    }).expect(409);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.arrivedAt).toBeNull();
    expect(row.status).not.toBe('em_atendimento');
  });

  it('van: quantidade e nomes vêm da mesma lista, antes e depois da saída', async () => {
    expect((await hoje()).van).toBeNull();
    const kiko = await client('Lia Matos', 'Kiko');
    const pipoca = await client('Davi Nunes', 'Pipoca');
    const kId = await reserveOn(kiko, today, true);
    await reserveOn(pipoca, today, true);
    let v = (await hoje()).van;
    expect(v).toMatchObject({ pets: 2, seats: 6 });
    expect(v?.names.sort()).toEqual(['Kiko', 'Pipoca']);
    await enter({
      petId: kiko.pet,
      appointmentId: kId,
      bringer: { kind: 'tutor', name: 'Lia Matos' },
      billing: 'avulsa',
    }).expect(201);
    await leave({ appointmentId: kId, pickup: { kind: 'tutor', name: 'Lia Matos' } }).expect(201);
    v = (await hoje()).van;
    expect(v?.pets).toBe(2);
    expect(v?.names.sort()).toEqual(['Kiko', 'Pipoca']);
  });
});

import { type AuthResponse, DEFAULT_ROOMS, type Hoje, type PlantaConfig } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let other: AuthResponse;
let diaria: string;
let today: string;

const http = (who: AuthResponse) => ({
  get: (p: string) => ctx.http().get(`/v1/creche/${p}`).set(...bearer(who)),
  put: (p: string, body: object) => ctx.http().put(`/v1/creche/${p}`).set(...bearer(who)).send(body),
  patch: (p: string, body: object) => ctx.http().patch(`/v1/creche/${p}`).set(...bearer(who)).send(body),
  del: (p: string) => ctx.http().delete(`/v1/creche/${p}`).set(...bearer(who)),
  post: (p: string, body: object) => ctx.http().post(`/v1/creche/${p}`).set(...bearer(who)).send(body),
});

const hoje = async (who = owner): Promise<Hoje> => (await http(who).get('hoje').expect(200)).body;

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

/** Reserva para hoje e dá a entrada: o pet fica "na casa". */
const inHouse = async (pet: string, size: string): Promise<string> => {
  const c = await ctx
    .http()
    .post('/v1/clients')
    .set(...bearer(owner))
    .send({ name: `Tutor de ${pet}`, pets: [{ name: pet, species: 'cao' }] })
    .expect(201);
  const petId = c.body.pets[0].id as string;
  await http(owner).patch(`pets/${petId}/porte`, { size }).expect(200);
  const id = (
    await ctx
      .http()
      .post('/v1/appointments')
      .set(...bearer(owner))
      .send({
        clientId: c.body.id,
        petId,
        serviceId: diaria,
        employeeId: null,
        startsAt: `${today}T09:00:00-03:00`,
      })
      .expect(201)
  ).body.id as string;
  await http(owner)
    .post('entrada', { petId, appointmentId: id, bringer: { kind: 'tutor', name: 'Tutor' }, billing: 'avulsa' })
    .expect(201);
  return id;
};

describe('Planta do dia (PET-122)', () => {
  it('creche sem configurar usa o modelo pronto, no Hoje e na rota da planta', async () => {
    const h = await hoje();
    expect(h.planta).toEqual({ rooms: DEFAULT_ROOMS, custom: false });
    const g = (await http(owner).get('planta').expect(200)).body as PlantaConfig;
    expect(g.custom).toBe(false);
    expect(g.rooms.map((r) => r.name)).toEqual([
      'Pátio',
      'Pequenos',
      'Filhotes',
      'Banho',
      'Hotel',
      'Recepção',
      'Consultório',
    ]);
  });

  it('mover o pet de cômodo vale para a visita e volta ao padrão com null', async () => {
    const id = await inHouse('Rex', 'grande');
    let h = await hoje();
    expect(h.present.find((p) => p.appointmentId === id)!.roomKey).toBeNull();
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'pequenos' }).expect(200);
    h = await hoje();
    expect(h.present.find((p) => p.appointmentId === id)!.roomKey).toBe('pequenos');
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: null }).expect(200);
    h = await hoje();
    expect(h.present.find((p) => p.appointmentId === id)!.roomKey).toBeNull();
  });

  it('não move para cômodo que não existe, para recepção, nem pet que ainda não entrou; outra loja não enxerga', async () => {
    const id = await inHouse('Bidu', 'pequeno');
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'sotao' }).expect(422);
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'recepcao' }).expect(422);
    await http(other).patch(`visitas/${id}/comodo`, { roomKey: 'patio' }).expect(404);
  });

  it('quem está em atendimento sem entrada gravada (demonstração) também pode ser movido, mas não quem saiu', async () => {
    const id = await inHouse('Toto', 'medio');
    await ctx.prisma.appointment.update({ where: { id }, data: { arrivedAt: null, status: 'em_atendimento' } });
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'filhotes' }).expect(200);
    expect((await hoje()).present.find((p) => p.appointmentId === id)!.roomKey).toBe('filhotes');
    await ctx.prisma.appointment.update({ where: { id }, data: { departedAt: new Date() } });
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'patio' }).expect(422);
  });

  it('desfazer a entrada limpa o cômodo escolhido', async () => {
    const id = await inHouse('Lola', 'medio');
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'banho' }).expect(200);
    await http(owner).post('desfazer', { appointmentId: id, step: 'entrada' }).expect(201);
    const row = await ctx.prisma.appointment.findUniqueOrThrow({ where: { id } });
    expect(row.roomKey).toBeNull();
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'patio' }).expect(422);
  });

  it('a creche troca os cômodos e volta ao modelo; as visitas movidas voltam ao padrão', async () => {
    const id = await inHouse('Mel', 'grande');
    await http(owner).patch(`visitas/${id}/comodo`, { roomKey: 'filhotes' }).expect(200);
    const rooms = [
      { key: 'patio', name: 'Quintal', kind: 'patio', capacity: 20, turmas: ['medios', 'grandes'] },
      { key: 'hotel', name: 'Hotel', kind: 'hotel', capacity: 4, turmas: [] },
    ];
    const saved = (await http(owner).put('planta', { rooms }).expect(200)).body as PlantaConfig;
    expect(saved.custom).toBe(true);
    expect(saved.rooms.map((r) => r.name)).toEqual(['Quintal', 'Hotel']);
    const h = await hoje();
    expect(h.planta!.rooms).toHaveLength(2);
    expect(h.present.find((p) => p.appointmentId === id)!.roomKey).toBeNull();
    // outra creche continua no modelo
    expect((await hoje(other)).planta!.custom).toBe(false);

    const back = (await http(owner).del('planta').expect(200)).body as PlantaConfig;
    expect(back).toEqual({ rooms: DEFAULT_ROOMS, custom: false });
  });

  it('valida a configuração: nomes e chaves repetidos e lugares fora da faixa', async () => {
    const room = { key: 'a', name: 'A', kind: 'patio', capacity: 5, turmas: [] };
    await http(owner).put('planta', { rooms: [] }).expect(400);
    await http(owner).put('planta', { rooms: [room, { ...room, name: 'B' }] }).expect(400);
    await http(owner).put('planta', { rooms: [room, { ...room, key: 'b' }] }).expect(400);
    await http(owner).put('planta', { rooms: [{ ...room, capacity: 999 }] }).expect(400);
    await http(owner).put('planta', { rooms: [{ ...room, kind: 'sotao' }] }).expect(400);
  });
});

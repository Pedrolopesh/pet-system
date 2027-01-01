import type { AuthResponse, PetFicha } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let clientId: string;
let thor: string;
let mel: string;

const http = () => ctx.http();
const patch = (id: string, body: Record<string, unknown>, who = owner) =>
  http()
    .patch(`/v1/creche/pets/${id}`)
    .set(...bearer(who))
    .send(body);

/** Tudo o que o PATCH não pode mexer, lido direto do banco. */
async function snapshot() {
  const client = await ctx.prisma.client.findUniqueOrThrow({
    where: { id: clientId },
    include: {
      pets: { orderBy: { name: 'asc' } },
    },
  });
  const [vaccinations, authorized] = await Promise.all([
    ctx.prisma.vaccination.findMany({ where: { petId: thor } }),
    ctx.prisma.authorizedPerson.findMany({ where: { clientId } }),
  ]);
  return { client, vaccinations, authorized };
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  const created = (
    await http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({
        name: 'Lucas Andrade',
        phone: '11991204410',
        email: 'lucas@exemplo.com',
        notes: 'Prefere contato por mensagem',
        pickupAddress: 'Rua do Tutor, 100',
        pets: [
          { name: 'Thor', species: 'cao', breed: 'Golden', pickupAddress: 'Rua do Thor, 5' },
          { name: 'Mel', species: 'gato', breed: 'Siamês' },
        ],
      })
      .expect(201)
  ).body;
  clientId = created.id;
  thor = created.pets.find((p: { name: string }) => p.name === 'Thor').id;
  mel = created.pets.find((p: { name: string }) => p.name === 'Mel').id;
  await ctx.prisma.pet.update({ where: { id: thor }, data: { photoKey: 'pets/thor.jpg' } });
  await http()
    .post(`/v1/pets/${thor}/vaccinations`)
    .set(...bearer(owner))
    .send({ vaccine: 'Antirrábica', appliedAt: '2026-01-10', nextDoseAt: '2027-01-10' })
    .expect(201);
  await http()
    .post(`/v1/creche/pets/${thor}/autorizados`)
    .set(...bearer(owner))
    .send({ name: 'Camila (esposa)', phone: '(11) 98888-7777' })
    .expect(201);
});
afterAll(async () => ctx.app.close());

describe('PATCH /creche/pets/:id, editar pet e tutor pela ficha (PET-246)', () => {
  it('grava os seis campos e devolve a ficha com os valores novos', async () => {
    const res = await patch(thor, {
      name: 'Thorzinho',
      breed: 'Labrador',
      species: 'outro',
      size: 'grande',
      tutorName: 'Lucas A. Andrade',
      tutorPhone: '(11) 97777-6666',
    }).expect(200);
    const f: PetFicha = res.body;
    expect(f).toMatchObject({
      name: 'Thorzinho',
      breed: 'Labrador',
      species: 'outro',
      size: 'grande',
      tutor: { name: 'Lucas A. Andrade', phone: '(11) 97777-6666' },
    });
    const row = await ctx.prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    expect(row.phone).toBe('11977776666');
  });

  it('com um tutor de 2 pets, editar 1 não muda o outro, a foto, o e-mail, as notas, os endereços, as vacinas nem os autorizados', async () => {
    const before = await snapshot();
    await patch(thor, { name: 'Thor II', size: null }).expect(200);
    const after = await snapshot();

    const { pets: petsBefore, ...clientBefore } = before.client;
    const { pets: petsAfter, ...clientAfter } = after.client;
    expect(clientAfter).toEqual(clientBefore);
    const melBefore = petsBefore.find((p) => p.id === mel);
    expect(petsAfter.find((p) => p.id === mel)).toEqual(melBefore);
    const thorAfter = petsAfter.find((p) => p.id === thor)!;
    const thorBefore = petsBefore.find((p) => p.id === thor)!;
    expect(thorAfter).toEqual({
      ...thorBefore,
      name: 'Thor II',
      size: null,
      updatedAt: thorAfter.updatedAt,
    });
    expect(thorAfter.photoKey).toBe('pets/thor.jpg');
    expect(thorAfter.pickupAddress).toBe('Rua do Thor, 5');
    expect(after.vaccinations).toEqual(before.vaccinations);
    expect(after.authorized).toEqual(before.authorized);
    expect(after.client.email).toBe('lucas@exemplo.com');
    expect(after.client.notes).toBe('Prefere contato por mensagem');
  });

  it('corpo vazio não muda nada', async () => {
    const before = await snapshot();
    await patch(mel, {}).expect(200);
    expect((await snapshot()).client).toEqual(before.client);
  });

  it('pet de outra loja responde 404 e não altera nada', async () => {
    const other = await signup(ctx);
    const before = await snapshot();
    await patch(thor, { name: 'Invasor', tutorName: 'Invasor', tutorPhone: '11900000000' }, other).expect(404);
    expect(await snapshot()).toEqual(before);
  });

  it('valida: nome e tutor obrigatórios, limites, espécie, porte e telefone', async () => {
    const before = await snapshot();
    await patch(thor, { name: '   ' }).expect(400);
    await patch(thor, { name: 'x'.repeat(41) }).expect(400);
    await patch(thor, { breed: 'x'.repeat(41) }).expect(400);
    await patch(thor, { species: 'passaro' }).expect(400);
    await patch(thor, { size: 'gigante' }).expect(400);
    await patch(thor, { tutorName: '' }).expect(400);
    await patch(thor, { tutorName: 'x'.repeat(81) }).expect(400);
    await patch(thor, { tutorPhone: '123456789' }).expect(400);
    await patch(thor, { tutorPhone: '' }).expect(400);
    expect(await snapshot()).toEqual(before);
    await patch(thor, { name: 'x'.repeat(40), breed: 'x'.repeat(40), tutorPhone: '1133334444' }).expect(200);
  });

  it('exige login', async () => {
    await http().patch(`/v1/creche/pets/${thor}`).send({ name: 'Sem login' }).expect(401);
  });
});

describe('telefone da pessoa autorizada (PET-246)', () => {
  const add = (phone: string) =>
    http()
      .post(`/v1/creche/pets/${thor}/autorizados`)
      .set(...bearer(owner))
      .send({ name: 'Pedro', phone });

  it('recusa 9 dígitos e aceita 0, 10 e 11', async () => {
    await add('119888877').expect(400);
    await add('').expect(201);
    await add('1133334444').expect(201);
    await add('(11) 98888-7777').expect(201);
  });
});

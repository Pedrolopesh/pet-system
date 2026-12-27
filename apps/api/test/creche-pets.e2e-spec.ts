import type {
  AuthResponse,
  Pacotes,
  PetFicha,
  PetList,
  SellPackageResult,
} from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, signup } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let pacote: string;
let thor: string;
let mel: string;

const http = () => ctx.http();
const get = async <T>(path: string, who = owner): Promise<T> =>
  (
    await http()
      .get(`/v1${path}`)
      .set(...bearer(who))
      .expect(200)
  ).body;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  const svc = (body: Record<string, unknown>) =>
    http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({
        category: 'servico',
        cost: 0,
        stock: null,
        durationMinutes: 540,
        serviceLine: 'creche',
        ...body,
      })
      .expect(201)
      .then((r) => r.body.id as string);
  await svc({ name: 'Diária', price: 9500, billingType: 'diaria', occupiesSlot: true });
  pacote = await svc({
    name: '4 diárias',
    price: 34000,
    billingType: 'pacote',
    packageDays: 4,
    validityDays: 30,
  });
  await http()
    .post('/v1/employees')
    .set(...bearer(owner))
    .send({ name: 'Carla', role: 'atendente' })
    .expect(201);
  const mk = async (tutor: string, name: string, phone: string, species = 'cao') =>
    (
      await http()
        .post('/v1/clients')
        .set(...bearer(owner))
        .send({ name: tutor, phone, pets: [{ name, species, breed: 'Golden' }] })
        .expect(201)
    ).body.pets[0].id as string;
  thor = await mk('Lucas Andrade', 'Thor', '11991204410');
  mel = await mk('Marina Costa', 'Mel', '11984321170', 'gato');
  await http()
    .post(`/v1/pets/${thor}/vaccinations`)
    .set(...bearer(owner))
    .send({ vaccine: 'Antirrábica', appliedAt: '2025-01-10', nextDoseAt: '2025-12-02' })
    .expect(201);
});
afterAll(async () => ctx.app.close());

describe('Pets e tutores, ficha e pacotes (PET-23)', () => {
  it('lista com contagens por filtro, busca por nome, tutor e telefone', async () => {
    const all = await get<PetList>('/creche/pets');
    expect(all).toMatchObject({ allPets: 2, tutors: 2, total: 2 });
    expect(all.counts).toMatchObject({ todos: 2, vacina_vencida: 1, sem_pacote: 2 });
    const thorRow = all.items.find((i) => i.name === 'Thor')!;
    expect(thorRow).toMatchObject({
      tutorName: 'Lucas Andrade',
      tutorPhone: '(11) 99120-4410',
      packageLabel: null,
    });
    expect(thorRow.species).toBe('cao');
    expect(all.items.find((i) => i.name === 'Mel')!.species).toBe('gato');
    expect(thorRow.vaccine.state).toBe('vencida');
    expect(
      (await get<PetList>('/creche/pets?filter=vacina_vencida')).items.map((i) => i.name),
    ).toEqual(['Thor']);
    // PET-155: filtros de vacina da tela Vacinas
    expect(all.counts).toMatchObject({ vacina_em_dia: 0, vacina_sem_registro: 1 });
    expect(
      (await get<PetList>('/creche/pets?filter=vacina_sem_registro')).items.map((i) => i.name),
    ).toEqual(['Mel']);
    expect((await get<PetList>('/creche/pets?filter=vacina_em_dia')).total).toBe(0);
    expect((await get<PetList>('/creche/pets?q=marina')).items.map((i) => i.name)).toEqual(['Mel']);
    expect((await get<PetList>('/creche/pets?q=99120')).items.map((i) => i.name)).toEqual(['Thor']);
    expect((await get<PetList>('/creche/pets?q=zzz')).total).toBe(0);
  });

  it('vender pacote: a venda grava o saldo, aparece em Pacotes e na lista (saldo acabando quando restam 2)', async () => {
    const sold = (
      await http()
        .post('/v1/creche/pacotes/vender')
        .set(...bearer(owner))
        .send({ petId: thor, productId: pacote, price: 30000, payment: 'pix' })
        .expect(201)
    ).body as SellPackageResult;
    expect(sold).toMatchObject({ petName: 'Thor', available: 4 });
    const sale = (await get<{ items: { total: number }[] }>('/sales')).items[0]!;
    expect(sale.total).toBe(30000);

    const view = await get<Pacotes>('/creche/pacotes');
    expect(view.activeCount).toBe(1);
    expect(view.types.find((t) => t.productId === pacote)).toMatchObject({
      days: 4,
      price: 34000,
      pets: 1,
    });
    expect(view.balances).toEqual([
      expect.objectContaining({ petName: 'Thor', left: 4, total: 4, state: 'ok' }),
    ]);
    const list = await get<PetList>('/creche/pets');
    expect(list.items.find((i) => i.name === 'Thor')!.packageLabel).toBe('4 diárias · saldo 4');
    expect(list.counts.sem_pacote).toBe(1);

    await http()
      .post('/v1/creche/pacotes/vender')
      .set(...bearer(owner))
      .send({ petId: mel, productId: pacote, price: 99999 })
      .expect(400);
  });

  it('vender mensal: sem total de diárias e o pet aparece nos saldos (PET-115)', async () => {
    const other = await signup(ctx);
    const post = (path: string, body: Record<string, unknown>) =>
      http()
        .post(`/v1${path}`)
        .set(...bearer(other))
        .send(body)
        .expect(201);
    const mensal = (
      await post('/products', {
        category: 'servico',
        name: 'Mensal',
        price: 60000,
        cost: 0,
        stock: null,
        durationMinutes: 540,
        serviceLine: 'creche',
        billingType: 'mensal',
      })
    ).body.id as string;
    const pet = (
      await post('/clients', {
        name: 'Rita',
        phone: '11977776666',
        pets: [{ name: 'Nina', species: 'cao', breed: '' }],
      })
    ).body.pets[0].id as string;

    const sold = (await post('/creche/pacotes/vender', { petId: pet, productId: mensal }))
      .body as SellPackageResult;
    expect(sold).toMatchObject({ petName: 'Nina', available: null });
    const view = await get<Pacotes>('/creche/pacotes', other);
    expect(view.activeCount).toBe(1);
    expect(view.balances).toEqual([
      expect.objectContaining({ petName: 'Nina', left: null, total: null, state: 'ok' }),
    ]);
  });

  it('ficha: tutor, pessoas autorizadas (adicionar e tirar), carteira e pacote', async () => {
    let f = await get<PetFicha>(`/creche/pets/${thor}`);
    expect(f).toMatchObject({ name: 'Thor', tutor: { name: 'Lucas Andrade' } });
    expect(f.pack).toMatchObject({ left: 4, total: 4, mensal: false });
    expect(f.vaccines[0]).toMatchObject({ vaccine: 'Antirrábica', state: 'vencida' });
    expect(f.vaccines[0]!.label).toMatch(/^Vencida há \d+ dias?$/);

    f = (
      await http()
        .post(`/v1/creche/pets/${thor}/autorizados`)
        .set(...bearer(owner))
        .send({ name: 'Camila (esposa)', phone: '(11) 98888-7777' })
        .expect(201)
    ).body;
    expect(f.authorized).toEqual([
      expect.objectContaining({ name: 'Camila (esposa)', phone: '(11) 98888-7777' }),
    ]);
    f = (
      await http()
        .delete(`/v1/creche/pets/${thor}/autorizados/${f.authorized[0]!.id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body;
    expect(f.authorized).toEqual([]);

    const other = await signup(ctx);
    await http()
      .get(`/v1/creche/pets/${thor}`)
      .set(...bearer(other))
      .expect(404);
  });
});

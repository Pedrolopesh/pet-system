import type { AuthResponse, Client, TutorMe, TutorSession } from '@petsystem/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PetPhotoService } from '../src/modules/pet-photo/pet-photo.service.js';
import { bearer, createTestApp, type Ctx, NOW, signup, uniqueEmail } from './helpers.js';

// Foto do pet (PET-35) com Postgres de verdade: portal, painel, cascata do cliente e nova tentativa.

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `foto-${Date.now().toString(36)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
});
beforeEach(() => {
  ctx.clock.set(NOW);
  ctx.petFiles.reset();
});
afterAll(async () => ctx.app.close());

const image = (format: 'jpeg' | 'png' = 'jpeg') =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: '#2563eb' } })
    [format]()
    .toBuffer();

/** Cliente com um pet criado pelo painel e o token do portal desse mesmo e-mail. */
async function tutorWithPet(): Promise<{ client: Client; petId: string; token: string }> {
  const email = uniqueEmail('tutor');
  const client = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(owner))
      .send({ name: 'Rita Tutora', email, pets: [{ name: 'Bidu', species: 'cao' }] })
      .expect(201)
  ).body as Client;
  await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const session = (
    await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)
  ).body as TutorSession;
  return { client, petId: client.pets[0]!.id, token: session.token };
}

const portalPhoto = (token: string, petId: string, body: Buffer, type = 'image/jpeg') =>
  ctx
    .http()
    .put(`/v1/tutor/pets/${petId}/photo`)
    .set('Authorization', `Bearer ${token}`)
    .attach('file', body, { filename: 'foto', contentType: type });

const panelPhoto = (petId: string, body: Buffer, type = 'image/jpeg') =>
  ctx
    .http()
    .put(`/v1/pets/${petId}/photo`)
    .set(...bearer(owner))
    .attach('file', body, { filename: 'foto', contentType: type });

describe('foto do pet', () => {
  it('tutor envia a foto do próprio pet e o TutorMe devolve o link assinado', async () => {
    const { petId, token } = await tutorWithPet();
    const res = await portalPhoto(token, petId, await image()).expect(200);
    const me = res.body as TutorMe;
    const key = `shops/${owner.shop.id}/pets/${petId}.jpg`;
    expect(ctx.petFiles.list('shops/')).toContain(key);
    const url = me.pets[0]!.photoUrl!;
    expect(ctx.petFiles.serve(url)).not.toBeNull();
    expect(Number(new URL(url).searchParams.get('X-Amz-Expires'))).toBeLessThanOrEqual(3600);
    // Pet sem foto devolve null.
    const other = await tutorWithPet();
    const me2 = (
      await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${other.token}`).expect(200)
    ).body as TutorMe;
    expect(me2.pets[0]!.photoUrl).toBeNull();
  });

  it('tutor A no pet do tutor B dá 404 e nada é gravado', async () => {
    const a = await tutorWithPet();
    const b = await tutorWithPet();
    await portalPhoto(a.token, b.petId, await image()).expect(404);
    expect(ctx.petFiles.files.size).toBe(0);
    const row = await ctx.prisma.pet.findUniqueOrThrow({ where: { id: b.petId } });
    expect(row.photoKey).toBeNull();
  });

  it('6 MB e PDF dão 400 e o pet mantém a foto', async () => {
    const { petId, token } = await tutorWithPet();
    await portalPhoto(token, petId, await image()).expect(200);
    const before = (await ctx.prisma.pet.findUniqueOrThrow({ where: { id: petId } })).photoKey;
    const big = await portalPhoto(token, petId, Buffer.alloc(6 * 1024 * 1024, 1)).expect(400);
    expect(big.body.code).toBe('INVALID_MEDIA');
    const pdf = await portalPhoto(token, petId, Buffer.from('%PDF-1.7\n'), 'application/pdf').expect(
      400,
    );
    expect(pdf.body.code).toBe('INVALID_MEDIA');
    expect((await ctx.prisma.pet.findUniqueOrThrow({ where: { id: petId } })).photoKey).toBe(
      before,
    );
  });

  it('funcionário troca pelo painel, o portal mostra a nova e o arquivo antigo some', async () => {
    const { petId, token } = await tutorWithPet();
    await portalPhoto(token, petId, await image('jpeg')).expect(200);
    const old = `shops/${owner.shop.id}/pets/${petId}.jpg`;
    expect(ctx.petFiles.files.has(old)).toBe(true);

    const res = await panelPhoto(petId, await image('png'), 'image/png').expect(200);
    expect(res.body.photoUrl).toContain(`${petId}.png`);
    expect(ctx.petFiles.files.has(old)).toBe(false);
    const me = (
      await ctx.http().get('/v1/tutor/me').set('Authorization', `Bearer ${token}`).expect(200)
    ).body as TutorMe;
    expect(me.pets[0]!.photoUrl).toContain(`${petId}.png`);
    const detail = (
      await ctx
        .http()
        .get(`/v1/clients/${me.client.id}`)
        .set(...bearer(owner))
        .expect(200)
    ).body as Client;
    expect(detail.pets[0]!.photoUrl).toContain(`${petId}.png`);
  });

  it('funcionário de outra loja recebe 404', async () => {
    const { petId } = await tutorWithPet();
    const stranger = await signup(ctx);
    await ctx
      .http()
      .put(`/v1/pets/${petId}/photo`)
      .set(...bearer(stranger))
      .attach('file', await image(), { filename: 'f.jpg', contentType: 'image/jpeg' })
      .expect(404);
    expect(ctx.petFiles.files.size).toBe(0);
  });
});

describe('exclusão do arquivo', () => {
  it('apagar o cliente (cascata) apaga o arquivo do pet', async () => {
    const { client, petId } = await tutorWithPet();
    await panelPhoto(petId, await image()).expect(200);
    expect(ctx.petFiles.list('shops/').some((k) => k.includes(petId))).toBe(true);
    await ctx
      .http()
      .delete(`/v1/clients/${client.id}`)
      .set(...bearer(owner))
      .expect(204);
    expect(ctx.petFiles.list('shops/').some((k) => k.includes(petId))).toBe(false);
  });

  it('tirar o pet do cliente apaga o arquivo', async () => {
    const { client, petId } = await tutorWithPet();
    await panelPhoto(petId, await image()).expect(200);
    await ctx
      .http()
      .put(`/v1/clients/${client.id}`)
      .set(...bearer(owner))
      .send({ name: client.name, email: client.email, pets: [] })
      .expect(200);
    expect(ctx.petFiles.list('shops/').some((k) => k.includes(petId))).toBe(false);
  });

  it('com o R2 fora do ar o pet é apagado e a chave fica registrada para nova tentativa', async () => {
    const { client, petId } = await tutorWithPet();
    await panelPhoto(petId, await image()).expect(200);
    const key = `shops/${owner.shop.id}/pets/${petId}.jpg`;
    ctx.petFiles.failRemove = true;
    await ctx
      .http()
      .delete(`/v1/clients/${client.id}`)
      .set(...bearer(owner))
      .expect(204);
    expect(await ctx.prisma.pet.findUnique({ where: { id: petId } })).toBeNull();
    expect(await ctx.prisma.pendingR2Deletion.count({ where: { key } })).toBe(1);
    expect(ctx.petFiles.files.has(key)).toBe(true);

    ctx.petFiles.failRemove = false;
    await ctx.app.get(PetPhotoService).retryPending();
    expect(await ctx.prisma.pendingR2Deletion.count({ where: { key } })).toBe(0);
    expect(ctx.petFiles.files.has(key)).toBe(false);
  });
});

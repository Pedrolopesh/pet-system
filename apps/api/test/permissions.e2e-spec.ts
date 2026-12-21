import { randomUUID } from 'node:crypto';

import type { AuthResponse, InviteLink, PermissionGrant } from '@petsystem/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let gerente: AuthResponse;
let atendente1: AuthResponse;
let atendente2: AuthResponse;

const join = async (role: 'gerente' | 'atendente'): Promise<AuthResponse> => {
  const link: InviteLink = (
    await ctx
      .http()
      .post('/v1/account/invites')
      .set(...bearer(owner))
      .send({ role })
      .expect(201)
  ).body;
  return (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: link.token, name: `Pessoa ${role}`, email: uniqueEmail(role), password: PASSWORD })
      .expect(201)
  ).body;
};

const grant = (as: AuthResponse, body: unknown) =>
  ctx
    .http()
    .post('/v1/account/permissions')
    .set(...bearer(as))
    .send(body as object);
const list = (as: AuthResponse) =>
  ctx
    .http()
    .get('/v1/account/permissions')
    .set(...bearer(as));
const brandColor = (as: AuthResponse) =>
  ctx
    .http()
    .patch('/v1/account/brand/color')
    .set(...bearer(as))
    .send({ brandColor: '#336699' });
const rows = (userId: string) => ctx.prisma.userPermission.count({ where: { userId } });

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  gerente = await join('gerente');
  atendente1 = await join('atendente');
  atendente2 = await join('atendente');
});
afterAll(async () => ctx.app.close());

describe('permissões por pessoa (PET-22)', () => {
  it('a tabela nasce vazia e a marca segue só para o dono', async () => {
    expect(await ctx.prisma.userPermission.count()).toBe(0);
    expect((await list(owner).expect(200)).body).toEqual([]);
    await brandColor(atendente1).expect(403);
  });

  it('libera editBrand para a atendente 1; atendente 2 e gerente seguem com 403', async () => {
    const res = await grant(owner, { userId: atendente1.user.id, permission: 'editBrand' }).expect(200);
    expect(res.body).toMatchObject({ userId: atendente1.user.id, permission: 'editBrand' });
    await brandColor(atendente1).expect(200);
    await brandColor(atendente2).expect(403);
    await brandColor(gerente).expect(403);
  });

  it('liberação repetida não duplica', async () => {
    await grant(owner, { userId: atendente1.user.id, permission: 'editBrand' }).expect(200);
    expect(await rows(atendente1.user.id)).toBe(1);
    expect(((await list(owner).expect(200)).body as PermissionGrant[]).length).toBe(1);
  });

  it('só o dono usa /account/permissions, mesmo quem tem a liberação', async () => {
    const body = { userId: atendente2.user.id, permission: 'editBrand' };
    for (const who of [gerente, atendente1, atendente2]) {
      await list(who).expect(403);
      await grant(who, body).expect(403);
      await ctx
        .http()
        .delete(`/v1/account/permissions/${randomUUID()}`)
        .set(...bearer(who))
        .expect(403);
    }
    expect(await rows(atendente2.user.id)).toBe(0);
  });

  it('chave diferente de editBrand é 400; liberar para o dono é 400', async () => {
    await grant(owner, { userId: atendente2.user.id, permission: 'manageAccount' }).expect(400);
    await grant(owner, { userId: atendente2.user.id, permission: 'qualquer' }).expect(400);
    await grant(owner, { userId: owner.user.id, permission: 'editBrand' }).expect(400);
    expect(await rows(owner.user.id)).toBe(0);
    expect(await rows(atendente2.user.id)).toBe(0);
  });

  it('usuário de outra loja é 404 e nada é gravado', async () => {
    const other = await signup(ctx);
    const before = await ctx.prisma.userPermission.count();
    await grant(owner, { userId: other.user.id, permission: 'editBrand' }).expect(404);
    await grant(owner, { userId: randomUUID(), permission: 'editBrand' }).expect(404);
    expect(await ctx.prisma.userPermission.count()).toBe(before);
    // e o dono de outra loja não enxerga nem apaga as liberações desta
    const id = ((await list(owner).expect(200)).body as PermissionGrant[])[0]!.id;
    await ctx
      .http()
      .delete(`/v1/account/permissions/${id}`)
      .set(...bearer(other))
      .expect(404);
    expect(await rows(atendente1.user.id)).toBe(1);
  });

  it('trocar o papel não apaga a liberação', async () => {
    await ctx
      .http()
      .patch(`/v1/account/members/${atendente1.user.id}`)
      .set(...bearer(owner))
      .send({ role: 'gerente' })
      .expect(204);
    expect(await rows(atendente1.user.id)).toBe(1);
    await ctx
      .http()
      .patch(`/v1/account/members/${atendente1.user.id}`)
      .set(...bearer(owner))
      .send({ role: 'atendente' })
      .expect(204);
    expect(await rows(atendente1.user.id)).toBe(1);
  });

  it('remover a liberação vale na requisição seguinte, com a mesma sessão', async () => {
    const id = ((await list(owner).expect(200)).body as PermissionGrant[])[0]!.id;
    await brandColor(atendente1).expect(200);
    await ctx
      .http()
      .delete(`/v1/account/permissions/${id}`)
      .set(...bearer(owner))
      .expect(204);
    await brandColor(atendente1).expect(403);
    await ctx
      .http()
      .delete(`/v1/account/permissions/${id}`)
      .set(...bearer(owner))
      .expect(404);
  });

  it('remover a pessoa da loja apaga as liberações dela', async () => {
    await grant(owner, { userId: atendente1.user.id, permission: 'editBrand' }).expect(200);
    expect(await rows(atendente1.user.id)).toBe(1);
    await ctx
      .http()
      .delete(`/v1/account/members/${atendente1.user.id}`)
      .set(...bearer(owner))
      .expect(204);
    expect(await rows(atendente1.user.id)).toBe(0);
  });

  it('o dono continua com a marca sem liberação', async () => {
    await brandColor(owner).expect(200);
  });

  it('na demonstração a leitura funciona e liberar/remover dão DEMO_READ_ONLY', async () => {
    const demo = (await ctx.http().post('/v1/auth/demo').expect(200)).body as AuthResponse;
    await list(demo).expect(200);
    const post = await grant(demo, { userId: demo.user.id, permission: 'editBrand' }).expect(403);
    expect(post.body.code).toBe('DEMO_READ_ONLY');
    const del = await ctx
      .http()
      .delete(`/v1/account/permissions/${randomUUID()}`)
      .set(...bearer(demo))
      .expect(403);
    expect(del.body.code).toBe('DEMO_READ_ONLY');
  });
});

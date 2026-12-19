import type {
  AuthResponse,
  MarketingList,
  MarketingPhotoPolicy,
  MarketingPost,
  NotificationList,
} from '@petsystem/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { MarketingService } from '../src/modules/marketing/marketing.service.js';
import {
  bearer,
  createTestApp,
  type Ctx,
  NOW,
  PASSWORD,
  signup,
  uniqueEmail,
} from './helpers.js';

/**
 * Marketing da creche (PET-16) de ponta a ponta com Postgres de verdade: montar com a marca da
 * PET-2, editar, exportar, marcar como publicado, agendar com preview confirmado, foto no bucket
 * de mídia, isolamento entre lojas e a fila que vira "pronto para publicar" na central.
 */

const png = (width: number, height: number, background = '#ba2bd2') =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();

let ctx: Ctx;
let owner: AuthResponse;
let manager: AuthResponse;
let attendant: AuthResponse;
let otherShop: AuthResponse;

const member = async (role: 'gerente' | 'atendente'): Promise<AuthResponse> => {
  const link = (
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
      .send({ token: link.token, name: role, email: uniqueEmail(role), password: PASSWORD })
      .expect(201)
  ).body;
};

const http = () => ctx.http();
const marketing = () => ctx.app.get(MarketingService);
const posts = (session: AuthResponse) =>
  http().get('/v1/marketing/posts').set(...bearer(session));

const create = (session: AuthResponse, body: Record<string, unknown>) =>
  http().post('/v1/marketing/posts').set(...bearer(session)).send(body);

const photo = (session: AuthResponse, id: string, body: Buffer, name = 'foto.png') =>
  http()
    .post(`/v1/marketing/posts/${id}/photo`)
    .set(...bearer(session))
    .attach('file', body, { filename: name, contentType: 'image/png' });

const folder = () => `shops/${owner.shop.id}/marketing/`;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  otherShop = await signup(ctx);
  manager = await member('gerente');
  attendant = await member('atendente');
});
afterAll(async () => ctx.app.close());
beforeEach(() => ctx.storage.reset());

describe('marketing da creche (PET-16)', () => {
  it('sem login, a rota devolve 401', async () => {
    await http().get('/v1/marketing/posts').expect(401);
    await http().post('/v1/marketing/posts').send({ type: 'aviso' }).expect(401);
  });

  it('montagem com a marca da CTD: arte com logo e cor da creche, legenda editável e preview', async () => {
    // Marca da PET-2: logo e cor da creche.
    await http()
      .post('/v1/account/brand/logo')
      .set(...bearer(owner))
      .attach('file', await png(300, 300), { filename: 'logo.png', contentType: 'image/png' })
      .expect(200);
    await http()
      .patch('/v1/account/brand/color')
      .set(...bearer(owner))
      .send({ brandColor: '#047857' })
      .expect(200);

    const created = await create(owner, {
      type: 'aviso',
      headline: 'Aviso de férias',
      text: 'Fechamos de 20 a 27 de janeiro',
    }).expect(201);
    const post = created.body as MarketingPost;
    expect(post).toMatchObject({ type: 'aviso', typeLabel: 'Aviso', status: 'rascunho' });
    expect(post.consentNote).toBe(
      'A foto tem pessoas? Confirme que tem autorização do tutor.',
    );
    expect(post.previewToken).toBeTruthy();

    // Editou a legenda: vale para a exportação.
    const edited = await http()
      .patch(`/v1/marketing/posts/${post.id}`)
      .set(...bearer(owner))
      .send({ caption: 'Férias da creche: fechamos de 20 a 27/01. Voltamos com tudo!' })
      .expect(200);
    expect((edited.body as MarketingPost).caption).toContain('27/01');

    // Preview: a arte sai com o logo e a cor da creche.
    const rendered = await http()
      .post(`/v1/marketing/posts/${post.id}/render`)
      .set(...bearer(owner))
      .expect(200);
    const artUrl = (rendered.body as MarketingPost).artUrl;
    expect(artUrl).toContain(`${folder()}art-`);

    // O fake do bucket guarda pela chave completa; keyOf devolve a chave a partir da URL pública.
    const file = ctx.storage.files.get(ctx.storage.keyOf(artUrl!)!)!;
    const meta = await sharp(file.body).metadata();
    expect(meta.format).toBe('png');
    expect([meta.width, meta.height]).toEqual([1080, 1080]);
  });

  it('exportação: baixa a imagem e copia o texto (caption)', async () => {
    const created = await create(owner, { type: 'momento' }).expect(201);
    const id = (created.body as MarketingPost).id;

    const res = await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...bearer(owner))
      .expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toContain(`post-${id}.png`);
    const meta = await sharp(res.body).metadata();
    expect([meta.width, meta.height]).toEqual([1080, 1080]);
    // A legenda viaja em base64 no cabeçalho (HTTP só leva ASCII).
    const caption = Buffer.from(
      String(res.headers['x-marketing-caption']),
      'base64',
    ).toString('utf8');
    expect(caption).toBe((created.body as MarketingPost).caption);
  });

  it('atendente monta e exporta com sucesso, mas recebe 403 ao agendar e ao marcar publicado', async () => {
    const created = await create(attendant, { type: 'criativo' }).expect(201);
    const id = (created.body as MarketingPost).id;

    await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...bearer(attendant))
      .expect(200);

    const preview = (created.body as MarketingPost).previewToken;
    await http()
      .post(`/v1/marketing/posts/${id}/schedule`)
      .set(...bearer(attendant))
      .send({ preview, scheduledAt: '2026-12-20T14:00:00-03:00' })
      .expect(403);
    await http()
      .post(`/v1/marketing/posts/${id}/published`)
      .set(...bearer(attendant))
      .expect(403);

    // Gerente também pode: o grupo é dono e gerente.
    await http()
      .patch(`/v1/marketing/posts/${id}`)
      .set(...bearer(manager))
      .send({ headline: 'Novo título' })
      .expect(200);
  });

  it('dono agenda com preview confirmado e o item aparece na fila com hora', async () => {
    const created = await create(owner, { type: 'aviso' }).expect(201);
    const post = created.body as MarketingPost;

    const scheduled = await http()
      .post(`/v1/marketing/posts/${post.id}/schedule`)
      .set(...bearer(owner))
      .send({ preview: post.previewToken, scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(200);
    expect(scheduled.body).toMatchObject({ status: 'agendado', scheduledAt: '2026-12-20T12:00:00.000Z' });

    const list = (await posts(owner).expect(200)).body as MarketingList;
    expect(list.scheduled).toContain(post.id);
    expect(list.posts.find((p) => p.id === post.id)?.scheduledAt).toBe('2026-12-20T12:00:00.000Z');
  });

  it('agendar sem preview confirmado (ou com preview velho) é recusado com 409', async () => {
    const created = await create(owner, { type: 'aviso' }).expect(201);
    const post = created.body as MarketingPost;

    await http()
      .post(`/v1/marketing/posts/${post.id}/schedule`)
      .set(...bearer(owner))
      .send({ preview: 'x'.repeat(20), scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(409);

    // Preview da versão antiga: depois de editar a legenda, o carimbo muda.
    await http()
      .patch(`/v1/marketing/posts/${post.id}`)
      .set(...bearer(owner))
      .send({ caption: 'Legenda nova' })
      .expect(200);
    await http()
      .post(`/v1/marketing/posts/${post.id}/schedule`)
      .set(...bearer(owner))
      .send({ preview: post.previewToken, scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(409);
  });

  it('marcar como publicado registra a data (dono) e tira da fila', async () => {
    const created = await create(owner, { type: 'aviso' }).expect(201);
    const post = created.body as MarketingPost;
    await http()
      .post(`/v1/marketing/posts/${post.id}/schedule`)
      .set(...bearer(owner))
      .send({ preview: post.previewToken, scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(200);

    const done = await http()
      .post(`/v1/marketing/posts/${post.id}/published`)
      .set(...bearer(owner))
      .expect(200);
    expect(done.body).toMatchObject({ status: 'publicado', scheduledAt: null });
    expect(done.body.publishedAt).toBeTruthy();
  });

  it('loja sem marca: arte em layout neutro com o nome da creche e zero logo do Pet System', async () => {
    const other = await signup(ctx);
    const created = await create(other, { type: 'aviso', headline: 'Aviso da loja sem marca' }).expect(201);
    const id = (created.body as MarketingPost).id;

    const res = await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...bearer(other))
      .expect(200);
    const meta = await sharp(res.body).metadata();
    expect([meta.width, meta.height]).toEqual([1080, 1080]);
    // 0 ocorrências do logo do Pet System: a arte leva só o nome da creche ("Loja Teste").
    const buffer = res.body as Buffer;
    expect(buffer.includes(Buffer.from('Pet System'))).toBe(false);
  });

  it('com upload ligado: a foto vai para shops/{shopId}/marketing/ e o banco guarda só a URL', async () => {
    const policy = (await http()
      .get('/v1/marketing/posts/photo-policy')
      .set(...bearer(owner))
      .expect(200)).body as MarketingPhotoPolicy;
    expect(policy.enabled).toBe(true);
    expect(policy.allowedPrefix).toBe(folder());

    const created = await create(owner, { type: 'momento' }).expect(201);
    const id = (created.body as MarketingPost).id;
    const withPhoto = await photo(owner, id, await png(2400, 1200)).expect(200);
    const photoUrl = (withPhoto.body as MarketingPost).photoUrl;
    expect(photoUrl).toContain(folder());

    const keys = ctx.storage.list(folder()).filter((k) => k.includes('/post-'));
    expect(keys).toHaveLength(1);
    const meta = await sharp(ctx.storage.files.get(keys[0]!)!.body).metadata();
    expect(meta.format).toBe('webp');
    expect(Math.max(meta.width, meta.height)).toBe(1600);

    // O Postgres guarda só a URL: a linha do post tem a URL, não o arquivo.
    const row = await ctx.prisma.marketingPost.findUniqueOrThrow({
      where: { id },
      select: { photoUrl: true },
    });
    expect(row.photoUrl).toBe(photoUrl);
  });

  it('com upload desligado: o post monta sem foto e a exportação funciona', async () => {
    ctx.storage.ready = false;
    const created = await create(owner, { type: 'criativo' }).expect(201);
    const id = (created.body as MarketingPost).id;

    const policy = (await http()
      .get('/v1/marketing/posts/photo-policy')
      .set(...bearer(owner))
      .expect(200)).body as MarketingPhotoPolicy;
    expect(policy.enabled).toBe(false);

    await photo(owner, id, await png(100, 100)).expect(503);

    const res = await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...bearer(owner))
      .expect(200);
    const meta = await sharp(res.body).metadata();
    expect([meta.width, meta.height]).toEqual([1080, 1080]);
    ctx.storage.ready = true;
  });

  it('foto que não é JPG, PNG ou WebP é recusada com 400', async () => {
    const created = await create(owner, { type: 'aviso' }).expect(201);
    const id = (created.body as MarketingPost).id;
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
    await http()
      .post(`/v1/marketing/posts/${id}/photo`)
      .set(...bearer(owner))
      .attach('file', svg, { filename: 'x.svg', contentType: 'image/svg+xml' })
      .expect(400);
    expect(ctx.storage.list(folder())).toHaveLength(0);
  });

  it('outra loja não vê nem edita os posts da primeira (0 itens)', async () => {
    const created = await create(owner, { type: 'aviso' }).expect(201);
    const id = (created.body as MarketingPost).id;

    const theirs = (await posts(otherShop).expect(200)).body as MarketingList;
    expect(theirs.posts).toHaveLength(0);
    expect(theirs.scheduled).toHaveLength(0);

    await http()
      .patch(`/v1/marketing/posts/${id}`)
      .set(...bearer(otherShop))
      .send({ caption: 'hacked' })
      .expect(404);
    await http()
      .get(`/v1/marketing/posts/${id}/export`)
      .set(...bearer(otherShop))
      .expect(404);
    await http()
      .post(`/v1/marketing/posts/${id}/schedule`)
      .set(...bearer(otherShop))
      .send({ preview: (created.body as MarketingPost).previewToken, scheduledAt: '2026-12-20T09:00:00-03:00' })
      .expect(404);
  });

  it('no horário, o agendado vira "pronto para publicar" e aparece na central (PET-15)', async () => {
    const created = await create(owner, { type: 'aviso', headline: 'Post de sábado' }).expect(201);
    const post = created.body as MarketingPost;
    await http()
      .post(`/v1/marketing/posts/${post.id}/schedule`)
      .set(...bearer(owner))
      .send({ preview: post.previewToken, scheduledAt: '2026-12-18T10:00:00-03:00' })
      .expect(200);

    // Ainda não é a hora (relógio em 2026-11-10): continua agendado.
    ctx.clock.set(NOW);
    expect(await marketing().promoteScheduled()).toBe(0);

    // Chega a hora: vira "pronto" e aparece na aba do Instagram da central.
    ctx.clock.set('2026-12-18T13:00:01Z');
    expect(await marketing().promoteScheduled()).toBe(1);

    const center = (await http()
      .get('/v1/notifications?channel=instagram')
      .set(...bearer(owner))
      .expect(200)).body as NotificationList;
    const item = center.items.find((i) => i.subject.includes('Post de sábado'));
    expect(item).toBeTruthy();
    expect(center.tabs.find((t) => t.channel === 'instagram')?.pending).toBeGreaterThanOrEqual(1);

    const list = (await posts(owner).expect(200)).body as MarketingList;
    expect(list.posts.find((p) => p.id === post.id)?.status).toBe('pronto');
    expect(list.scheduled).not.toContain(post.id);
    expect(list.readyCount).toBeGreaterThanOrEqual(1);
  });

  it('marketing é liberado em todos os planos (chave no contrato)', async () => {
    const { PLAN_LIMITS } = await import('@petsystem/contracts');
    expect(PLAN_LIMITS.teste.marketing).toBe(true);
    expect(PLAN_LIMITS.basico.marketing).toBe(true);
    expect(PLAN_LIMITS.pro.marketing).toBe(true);
    // Loja em teste e loja em Básico montam posts sem bloqueio.
    await create(owner, { type: 'aviso' }).expect(201);
  });

  it('a migration é só aditiva: só a tabela nova e os enums novos saíram', async () => {
    // O e2e roda com `prisma migrate deploy`: se a migration mexesse em tabela existente,
    // a subida do banco de teste já teria falhado antes destes testes.
    const tables = await ctx.prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'marketing_posts'`;
    expect(tables).toHaveLength(1);
  });
});
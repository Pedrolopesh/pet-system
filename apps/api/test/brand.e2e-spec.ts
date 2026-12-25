import type { AuthResponse, InviteLink, Shop } from '@petsystem/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FAKE_PUBLIC_URL } from './fake-brand-storage.js';
import { bearer, createTestApp, type Ctx, PASSWORD, signup, uniqueEmail } from './helpers.js';

let ctx: Ctx;
let owner: AuthResponse;
let slug: string;

const MB = 1024 * 1024;
const png = (width: number, height: number, background = '#ba2bd2') =>
  sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();
const folder = () => `shops/${owner.shop.id}/brand/`;

const upload = (
  session: AuthResponse,
  kind: string,
  body: Buffer,
  filename: string,
  contentType: string,
) =>
  ctx
    .http()
    .post(`/v1/account/brand/${kind}`)
    .set(...bearer(session))
    .attach('file', body, { filename, contentType });

const member = async (role: 'gerente' | 'atendente'): Promise<AuthResponse> => {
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
      .send({ token: link.token, name: 'Pessoa', email: uniqueEmail(role), password: PASSWORD })
      .expect(201)
  ).body;
};

const shopInDb = () =>
  ctx.prisma.shop.findUniqueOrThrow({
    where: { id: owner.shop.id },
    select: { logoUrl: true, coverUrl: true, brandColor: true },
  });

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = `creche-${owner.shop.id.slice(0, 8)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
});
afterAll(async () => ctx.app.close());
beforeEach(() => ctx.storage.reset());

describe('marca da creche', () => {
  it('loja sem marca continua com o padrão: tudo null no app e no portal', async () => {
    const me = await ctx
      .http()
      .get('/v1/auth/me')
      .set(...bearer(owner))
      .expect(200);
    expect(me.body.shop).toMatchObject({ logoUrl: null, coverUrl: null, brandColor: null });
    const pub = await ctx.http().get(`/v1/public/shops/${slug}`).expect(200);
    expect(pub.body).toMatchObject({ logoUrl: null, coverUrl: null, brandColor: null });
  });

  it('gerente e atendente recebem 403 em todas as rotas da marca', async () => {
    for (const session of [await member('gerente'), await member('atendente')]) {
      const image = await png(20, 20);
      const responses = [
        await upload(session, 'logo', image, 'a.png', 'image/png'),
        await upload(session, 'capa', image, 'a.png', 'image/png'),
        await ctx
          .http()
          .delete('/v1/account/brand/logo')
          .set(...bearer(session)),
        await ctx
          .http()
          .patch('/v1/account/brand/color')
          .set(...bearer(session))
          .send({ brandColor: '#047857' }),
      ];
      for (const res of responses) expect(res.status).toBe(403);
    }
    expect(ctx.storage.files.size).toBe(0);
    expect(await shopInDb()).toEqual({ logoUrl: null, coverUrl: null, brandColor: null });
  });

  it('31 MB, SVG e GIF: 400 sem mudar o banco nem o R2', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } })
      .gif()
      .toBuffer();
    await upload(owner, 'logo', Buffer.alloc(31 * MB), 'grande.jpg', 'image/jpeg').expect(400);
    await upload(owner, 'logo', svg, 'logo.svg', 'image/svg+xml').expect(400);
    await upload(owner, 'capa', gif, 'capa.gif', 'image/gif').expect(400);
    expect(ctx.storage.files.size).toBe(0);
    expect(await shopInDb()).toEqual({ logoUrl: null, coverUrl: null, brandColor: null });
  });

  it('#ffff00 é recusada com 400 e não muda a cor', async () => {
    await ctx
      .http()
      .patch('/v1/account/brand/color')
      .set(...bearer(owner))
      .send({ brandColor: '#ffff00' })
      .expect(400);
    expect((await shopInDb()).brandColor).toBeNull();
  });

  it('três cores: barra, ação e destaque são salvas e aparecem no app e no portal; clara passa, ilegível não', async () => {
    const put = (body: object) =>
      ctx
        .http()
        .patch('/v1/account/brand/color')
        .set(...bearer(owner))
        .send(body);
    const row = () =>
      ctx.prisma.shop.findUniqueOrThrow({
        where: { id: owner.shop.id },
        select: { brandColor: true, brandBarColor: true, brandAccentColor: true },
      });

    // Barra e destaque sem contraste com nenhum texto: recusados, nada muda.
    await put({ brandColor: '#047857', brandBarColor: '#787878' }).expect(400);
    await put({ brandColor: '#047857', brandAccentColor: 'roxo' }).expect(400);
    expect(await row()).toEqual({ brandColor: null, brandBarColor: null, brandAccentColor: null });

    // Barra clara é aceita (texto escuro por cima).
    const saved = await put({
      brandColor: '#047857',
      brandBarColor: '#FDE68A',
      brandAccentColor: '#c2410c',
    }).expect(200);
    expect(saved.body).toMatchObject({
      brandColor: '#047857',
      brandBarColor: '#fde68a',
      brandAccentColor: '#c2410c',
    });
    expect(await row()).toEqual({
      brandColor: '#047857',
      brandBarColor: '#fde68a',
      brandAccentColor: '#c2410c',
    });

    const me = await ctx
      .http()
      .get('/v1/auth/me')
      .set(...bearer(owner))
      .expect(200);
    expect(me.body.shop).toMatchObject({ brandBarColor: '#fde68a', brandAccentColor: '#c2410c' });
    const pub = await ctx.http().get(`/v1/public/shops/${slug}`).expect(200);
    expect(pub.body).toMatchObject({ brandBarColor: '#fde68a', brandAccentColor: '#c2410c' });

    // Só a cor principal (loja antiga): barra e destaque ficam como estavam; null em tudo volta ao padrão.
    await put({ brandColor: '#be123c' }).expect(200);
    expect((await row()).brandBarColor).toBe('#fde68a');
    await put({ brandColor: null, brandBarColor: null, brandAccentColor: null }).expect(200);
    expect(await row()).toEqual({ brandColor: null, brandBarColor: null, brandAccentColor: null });
  });

  it('logo, capa e cor aparecem no app e no portal do tutor', async () => {
    const logo = await upload(owner, 'logo', await png(2000, 1000), 'logo.png', 'image/png').expect(
      200,
    );
    const capa = await upload(owner, 'capa', await png(4000, 2000), 'capa.png', 'image/png').expect(
      200,
    );
    await ctx
      .http()
      .patch('/v1/account/brand/color')
      .set(...bearer(owner))
      .send({ brandColor: '#047857' })
      .expect(200);

    const keys = ctx.storage.list(folder());
    expect(keys).toHaveLength(2);
    const logoKey = keys.find((k) => k.includes('/logo-'))!;
    const capaKey = keys.find((k) => k.includes('/capa-'))!;
    const side = async (key: string) => {
      const meta = await sharp(ctx.storage.files.get(key)!.body).metadata();
      return [meta.format, Math.max(meta.width, meta.height)];
    };
    expect(await side(logoKey)).toEqual(['webp', 512]);
    expect(await side(capaKey)).toEqual(['webp', 1600]);

    const expected = {
      logoUrl: `${FAKE_PUBLIC_URL}/${logoKey}`,
      coverUrl: `${FAKE_PUBLIC_URL}/${capaKey}`,
      brandColor: '#047857',
    };
    expect((logo.body as Shop).logoUrl).toBe(expected.logoUrl);
    expect((capa.body as Shop).coverUrl).toBe(expected.coverUrl);
    expect(await shopInDb()).toEqual(expected);

    const me = await ctx
      .http()
      .get('/v1/auth/me')
      .set(...bearer(owner))
      .expect(200);
    expect(me.body.shop).toMatchObject(expected);
    const pub = await ctx.http().get(`/v1/public/shops/${slug}`).expect(200);
    expect(pub.body).toMatchObject(expected);
  });

  it('trocar o logo deixa só o arquivo novo na pasta da loja', async () => {
    await upload(owner, 'logo', await png(600, 600, '#2563eb'), 'a.png', 'image/png').expect(200);
    const first = ctx.storage.list(folder());
    const res = await upload(
      owner,
      'logo',
      await png(600, 600, '#be123c'),
      'b.png',
      'image/png',
    ).expect(200);
    const after = ctx.storage.list(folder());
    expect(after).toHaveLength(1);
    expect(after).not.toEqual(first);
    expect(res.body.logoUrl).toBe(`${FAKE_PUBLIC_URL}/${after[0]}`);
  });

  it('limpar logo, capa e cor volta à marca padrão', async () => {
    await upload(owner, 'logo', await png(100, 100), 'a.png', 'image/png').expect(200);
    await ctx
      .http()
      .delete('/v1/account/brand/logo')
      .set(...bearer(owner))
      .expect(200);
    await ctx
      .http()
      .delete('/v1/account/brand/capa')
      .set(...bearer(owner))
      .expect(200);
    await ctx
      .http()
      .patch('/v1/account/brand/color')
      .set(...bearer(owner))
      .send({ brandColor: null })
      .expect(200);
    expect(await shopInDb()).toEqual({ logoUrl: null, coverUrl: null, brandColor: null });
    expect(ctx.storage.list(folder())).toEqual([]);
  });
});

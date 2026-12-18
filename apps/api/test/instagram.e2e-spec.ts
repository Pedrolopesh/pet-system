import type {
  AuthResponse,
  InstagramActionResult,
  InstagramConnectResult,
  InstagramQueueItem,
  InstagramStatus,
  InviteLink,
  TutorDiaryPost,
} from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { diaryFolder } from '../src/modules/diary/diary.service.js';
import { instagramMediaFolder } from '../src/modules/instagram/instagram.js';
import { InstagramService } from '../src/modules/instagram/instagram.service.js';
import { downloaded } from './fake-instagram.js';
import { FAKE_MEDIA_URL } from './fake-media-storage.js';
import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

const SLOW = 120_000;

let ctx: Ctx;
let owner: AuthResponse;
let manager: AuthResponse;
let slug: string;
let ana: { email: string; bidu: string; rex: string };
let beto: { email: string; mel: string };

const folder = () => instagramMediaFolder(owner.shop.id);

/** Foto "JPEG": cabeçalho de JPEG e enchimento (o tipo sai do conteúdo, não do nome). */
const photo = (size = 1000): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 4, 1)]);

type Item = {
  kind: 'post' | 'story';
  externalId: string;
  caption?: string;
  publishedAt?: Date;
  size?: number;
};

/** Um item como a Meta devolveria: mídia já "baixada" em disco. */
async function metaItem(it: Item) {
  return {
    kind: it.kind,
    externalId: it.externalId,
    permalink: `https://www.instagram.com/p/${it.externalId}/`,
    caption: it.caption ?? '',
    publishedAt: it.publishedAt ?? null,
    file: await downloaded(photo(it.size ?? 1000)),
  };
}

/** Ativa a conexão de uma loja direto no banco (a PET-18 é quem deixa "ativa" de verdade). */
async function activate(shopId: string, intervalMinutes = 120) {
  await ctx.prisma.instagramConnection.upsert({
    where: { shopId },
    create: {
      shopId,
      igUserId: `ig-${shopId}`,
      username: '',
      accessToken: '',
      state: 'ativa',
      intervalMinutes,
    },
    update: { state: 'ativa', intervalMinutes },
  });
}

const status = (session: AuthResponse): Promise<InstagramStatus> =>
  ctx.http().get('/v1/instagram/status').set(...bearer(session)).then((r) => r.body);

const connect = (session: AuthResponse) =>
  ctx.http().post('/v1/instagram/connect').set(...bearer(session)).send({});

const demoSession = async (): Promise<AuthResponse> =>
  (await ctx.http().post('/v1/auth/demo').expect(200)).body as AuthResponse;

async function newClient(session: AuthResponse, name: string, pets: string[]) {
  const email = uniqueEmail(name.toLowerCase());
  const body = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(session))
      .send({ name, phone: '11999990000', email, pets: pets.map((p) => ({ name: p, species: 'cao' })) })
      .expect(201)
  ).body as { pets: { id: string; name: string }[] };
  return { email, ids: Object.fromEntries(body.pets.map((p) => [p.name, p.id])) };
}

async function enablePortal(session: AuthResponse): Promise<string> {
  const s = `creche-${session.shop.id.slice(0, 8)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(session))
    .send({ slug: s, bookingEnabled: true })
    .expect(200);
  return s;
}

const tutorTokens = new Map<string, string>();
async function tutorToken(shopSlug: string, email: string): Promise<string> {
  const cached = tutorTokens.get(`${shopSlug}:${email}`);
  if (cached) return cached;
  await ctx.http().post(`/v1/public/shops/${shopSlug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const session = (
    await ctx.http().post(`/v1/public/shops/${shopSlug}/verify`).send({ email, code }).expect(200)
  ).body as { token: string };
  tutorTokens.set(`${shopSlug}:${email}`, session.token);
  return session.token;
}

const tutorDiary = async (token: string): Promise<TutorDiaryPost[]> =>
  (await ctx.http().get('/v1/tutor/diary').set('Authorization', `Bearer ${token}`).expect(200)).body;

/** Conecta e ativa a loja; os testes que precisam de itens na fila usam a busca de verdade. */
async function connected(items: Item[] = []) {
  await connect(owner).expect(200);
  await activate(owner.shop.id);
  if (items.length > 0) {
    ctx.instagram.setItems(await Promise.all(items.map(metaItem)));
    await ctx.app.get(InstagramService).runSyncs(owner.shop.id);
  }
  return (await status(owner)).queue;
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = await enablePortal(owner);
  const invite: InviteLink = (
    await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role: 'gerente' }).expect(201)
  ).body;
  manager = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: invite.token, name: 'Gerente', email: uniqueEmail('gerente'), password: PASSWORD })
      .expect(201)
  ).body;
  const a = await newClient(owner, 'Ana', ['Bidu', 'Rex']);
  ana = { email: a.email, bidu: a.ids.Bidu!, rex: a.ids.Rex! };
  const b = await newClient(owner, 'Beto', ['Mel']);
  beto = { email: b.email, mel: b.ids.Mel! };
});
afterAll(async () => ctx.app.close());
beforeEach(async () => {
  ctx.media.reset();
  ctx.instagram.reset();
  ctx.clock.set(NOW);
  await ctx.prisma.instagramImport.deleteMany();
  await ctx.prisma.instagramConnection.deleteMany();
  await ctx.prisma.diaryPost.deleteMany();
});

describe('conexão', () => {
  it('a dona conecta e vê "aguardando aprovação da Meta"; a gerente recebe 403 pela API', async () => {
    expect(await status(owner)).toMatchObject({
      state: 'desconectada',
      intervalMinutes: 120,
      canEdit: true,
      queue: [],
    });

    const res = await connect(owner).expect(200);
    expect(res.body).toMatchObject({ state: 'aguardando_aprovacao' });
    expect(res.body.message).toContain('Aguardando aprovação da Meta');
    expect((await status(owner)).state).toBe('aguardando_aprovacao');

    // Gerente: vê a tela (somente leitura) e recebe 403 ao tentar conectar ou desistir.
    expect(await status(manager)).toMatchObject({ state: 'aguardando_aprovacao', canEdit: false });
    await connect(manager).expect(403);
    await ctx.http().delete('/v1/instagram/connection').set(...bearer(manager)).expect(403);
    await ctx
      .http()
      .patch('/v1/instagram/settings')
      .set(...bearer(manager))
      .send({ intervalMinutes: 60 })
      .expect(403);
    expect((await status(owner)).state).toBe('aguardando_aprovacao');
  }, SLOW);

  it('reconectar não desliga uma conexão que já está ativa', async () => {
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    const res = (await connect(owner).expect(200)).body as InstagramConnectResult;
    expect(res.state).toBe('ativa');
    expect((await status(owner)).state).toBe('ativa');
  });

  it('na demonstração a tela é somente leitura; sem conexão, desistir dá 404', async () => {
    const demo = await demoSession();
    expect((await status(demo)).canEdit).toBe(false);
    await connect(demo).expect(403);
    await ctx.http().delete('/v1/instagram/connection').set(...bearer(demo)).expect(403);
    await ctx.http().delete('/v1/instagram/connection').set(...bearer(owner)).expect(404);
  }, SLOW);

  it('a dona desconecta: o estado volta, o token é invalidado e nada é apagado', async () => {
    await connect(owner).expect(200);
    await ctx.prisma.instagramConnection.update({
      where: { shopId: owner.shop.id },
      data: { accessToken: 'abc' },
    });
    const res = (await ctx.http().delete('/v1/instagram/connection').set(...bearer(owner)).expect(200))
      .body as InstagramActionResult;
    expect(res).toEqual({ ok: true });
    expect(await status(owner)).toMatchObject({ state: 'desconectada', lastSyncError: null });
    const row = await ctx.prisma.instagramConnection.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(row.accessToken).toBe('');
    await ctx.http().delete('/v1/instagram/connection').set(...bearer(owner)).expect(404);
  });

  it('nenhuma rota devolve o token da conexão', async () => {
    await activate(owner.shop.id);
    await ctx.prisma.instagramConnection.update({
      where: { shopId: owner.shop.id },
      data: { accessToken: 'token-da-creche' }, // scan-allow: fake
    });
    const settings = await ctx.http().get('/v1/instagram/settings').set(...bearer(owner)).expect(200);
    const seen = JSON.stringify([await status(owner), settings.body]);
    expect(seen).not.toContain('token-da-creche');
  });

  it('o intervalo é por creche: a dona troca e os limites valem', async () => {
    await connect(owner).expect(200);
    const ok = await ctx
      .http()
      .patch('/v1/instagram/settings')
      .set(...bearer(owner))
      .send({ intervalMinutes: 60 })
      .expect(200);
    expect((ok.body as { connection: { intervalMinutes: number } }).connection.intervalMinutes).toBe(60);
    await ctx
      .http()
      .patch('/v1/instagram/settings')
      .set(...bearer(owner))
      .send({ intervalMinutes: 10 })
      .expect(400);
    await ctx
      .http()
      .patch('/v1/instagram/settings')
      .set(...bearer(owner))
      .send({ intervalMinutes: 721 })
      .expect(400);
    expect((await status(owner)).intervalMinutes).toBe(60);
  });
});

describe('job de busca', () => {
  it('enquanto a Meta não aprova (PET-18) nenhuma loja é buscada', async () => {
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    ctx.instagram.set(false);
    ctx.instagram.setItems([await metaItem({ kind: 'post', externalId: 'p1' })]);
    expect(await ctx.app.get(InstagramService).runSyncs(owner.shop.id)).toBe(0);
    expect(ctx.instagram.calls).toBe(0);
  });

  it('post publicado entre dois ciclos entra na fila na busca seguinte, com a mídia no bucket da loja', async () => {
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    const service = ctx.app.get(InstagramService);
    // Às 12h de Brasília rodou a primeira busca (nada publicado ainda).
    ctx.instagram.setItems([]);
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
    expect(await status(owner)).toMatchObject({ queue: [], lastSyncAt: new Date(NOW).toISOString() });

    // A creche publica um post entre dois ciclos.
    ctx.instagram.setItems([await metaItem({ kind: 'post', externalId: 'feed-1', caption: 'Piscina nova' })]);

    // 13:50 de Brasília (110 minutos depois): nada roda.
    ctx.clock.set('2026-11-10T16:50:00Z');
    expect(await service.runSyncs(owner.shop.id)).toBe(0);
    expect(ctx.instagram.calls).toBe(1);
    expect(await status(owner)).toMatchObject({ queue: [] });

    // 14:05 de Brasília (125 minutos depois): o post entra agora.
    ctx.clock.set('2026-11-10T17:05:00Z');
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
    const now = await status(owner);
    expect(now.queue).toHaveLength(1);
    expect(now.queue[0]).toMatchObject({ kind: 'post', externalId: 'feed-1', caption: 'Piscina nova', stale: false });
    const url = now.queue[0]!.media[0]!.url;
    expect(url.startsWith(`${FAKE_MEDIA_URL}/${folder()}`)).toBe(true);
    expect(ctx.media.keyOfUrl(url).startsWith(folder())).toBe(true);
    expect(ctx.media.keyOfUrl(url)).toMatch(/\.jpg$/);
    expect(ctx.media.serve(url)).not.toBeNull();
  }, SLOW);

  it('10 lojas conectadas: cada uma busca ~12 vezes no dia (padrão de 120 minutos) e nenhuma fica em erro', async () => {
    // Um por vez: cadastros paralelos com o mesmo nome disputam o mesmo slug e um deles cai em 409.
    const extra = [];
    for (let i = 0; i < 9; i++) extra.push(await signup(ctx));
    const shops = [owner, ...extra];
    const service = ctx.app.get(InstagramService);
    // A rotina roda a cada minuto e passa por todas as conexões ativas: um dia são 1440 passadas.
    const start = new Date(NOW).getTime();
    for (const shop of shops) await activate(shop.shop.id);
    for (let minute = 1; minute <= 1440; minute++) {
      ctx.clock.set(new Date(start + minute * 60_000).toISOString());
      await service.syncDueShops();
    }
    // 12 chamadas por loja em 120 em 120 minutos, com um ciclo de folga no começo e no fim do dia.
    expect(ctx.instagram.calls).toBeGreaterThanOrEqual(120);
    expect(ctx.instagram.calls).toBeLessThanOrEqual(130);
    for (const shop of shops) {
      const row = await ctx.prisma.instagramConnection.findUniqueOrThrow({
        where: { shopId: shop.shop.id },
        select: { state: true, lastSyncAt: true },
      });
      // Nenhuma erro de cota no log: nenhuma conexão caiu em "erro" e todas buscaram no dia.
      expect(row.state).toBe('ativa');
      expect(row.lastSyncAt).not.toBeNull();
    }
  }, 600_000);

  it('a rotina passa só pelas conexões ativas: desconectada e em erro ficam de fora', async () => {
    const other = await signup(ctx);
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    await activate(other.shop.id);
    await ctx.prisma.instagramConnection.update({
      where: { shopId: other.shop.id },
      data: { state: 'desconectada' },
    });
    ctx.instagram.setItems([]);
    expect(await ctx.app.get(InstagramService).syncDueShops()).toBe(1);
    expect(ctx.instagram.calls).toBe(1);
  });

  it('a busca para no próprio intervalo da creche (60 minutos)', async () => {
    await connect(owner).expect(200);
    await activate(owner.shop.id, 60);
    const service = ctx.app.get(InstagramService);
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
    ctx.clock.set('2026-11-10T15:30:00Z');
    expect(await service.runSyncs(owner.shop.id)).toBe(0);
    ctx.clock.set('2026-11-10T16:00:00Z');
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
  });

  it('id externo repetido não duplica item e não deixa objeto sobrando no bucket', async () => {
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    const service = ctx.app.get(InstagramService);
    ctx.instagram.setItems([await metaItem({ kind: 'story', externalId: 'story-9', size: 2000 })]);
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
    // No ciclo seguinte (14:05 de Brasília), a busca volta com o mesmo id externo.
    ctx.clock.set('2026-11-10T17:05:00Z');
    ctx.instagram.setItems([await metaItem({ kind: 'story', externalId: 'story-9', size: 2000 })]);
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
    expect((await status(owner)).queue).toHaveLength(1);
    expect(ctx.media.list(folder())).toHaveLength(1);
  });

  it('token expirado: a conexão vai para erro com o motivo e a busca para até reconectar', async () => {
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    const service = ctx.app.get(InstagramService);
    ctx.instagram.failWith = new Error('OAuth access token expired');
    expect(await service.runSyncs(owner.shop.id)).toBe(1);
    expect(await status(owner)).toMatchObject({ state: 'erro', lastSyncError: 'OAuth access token expired' });
    expect(await service.runSyncs(owner.shop.id)).toBe(0);
    await connect(owner).expect(200);
    expect((await status(owner)).state).toBe('aguardando_aprovacao');
  });

  it('loja de demonstração não é buscada, mesmo com conexão ativa', async () => {
    const demo = await demoSession();
    await activate(demo.shop.id);
    expect(await ctx.app.get(InstagramService).syncDueShops()).toBe(0);
    expect(ctx.instagram.calls).toBe(0);
    // Uma loja normal na mesma altura é buscada.
    await connect(owner).expect(200);
    await activate(owner.shop.id);
    expect(await ctx.app.get(InstagramService).syncDueShops()).toBe(1);
    expect(ctx.instagram.calls).toBe(1);
  });
});

describe('fila "para marcar"', () => {
  it('item parado na fila há mais de 2h dispara o alerta; com menos tempo, não', async () => {
    const [old] = await connected([{ kind: 'post', externalId: 'antigo' }]);
    // Entrou na fila às 12h de Brasília (15:00Z): 1h59m59s depois ainda não é velho.
    ctx.clock.set('2026-11-10T16:59:59Z');
    expect((await status(owner)).queue[0]).toMatchObject({ id: old!.id, stale: false });
    // Exatamente 2 horas depois, o alerta aparece.
    ctx.clock.set('2026-11-10T17:00:00Z');
    expect((await status(owner)).queue[0]).toMatchObject({ id: old!.id, stale: true });
  });

  it('equipe marca o pet: o tutor daquele pet vê uma vez, com a data; os outros não veem', async () => {
    const [story] = await connected([{ kind: 'story', externalId: 's-1', caption: 'Corrida da manhã' }]);
    const tokenAna = await tutorToken(slug, ana.email);
    expect(await tutorDiary(tokenAna)).toHaveLength(0);

    await ctx
      .http()
      .post(`/v1/instagram/queue/${story!.id}/mark`)
      .set(...bearer(manager))
      .send({ petId: ana.bidu })
      .expect(200);

    expect((await status(owner)).queue).toHaveLength(0);
    const anaPosts = await tutorDiary(tokenAna);
    expect(anaPosts).toHaveLength(1);
    expect(anaPosts[0]).toMatchObject({ caption: 'Corrida da manhã', origin: 'instagram', day: '2026-11-10' });
    expect(anaPosts[0]!.media).toHaveLength(1);
    expect(anaPosts[0]!.pets.map((p) => p.name)).toEqual(['Bidu']);
    expect(ctx.media.serve(anaPosts[0]!.media[0]!.url)).not.toBeNull();

    // Outro tutor da mesma creche e tutor de outra creche não veem.
    expect(await tutorDiary(await tutorToken(slug, beto.email))).toHaveLength(0);
    const other = await signup(ctx);
    const otherSlug = await enablePortal(other);
    const stranger = await newClient(other, 'Eva', ['Nina']);
    expect(await tutorDiary(await tutorToken(otherSlug, stranger.email))).toHaveLength(0);

    // Na lista da creche o post aparece com origem instagram.
    const crechePosts = (await ctx.http().get('/v1/diary').set(...bearer(owner)).expect(200)).body;
    expect(crechePosts[0]).toMatchObject({ origin: 'instagram' });
  }, SLOW);

  it('story nunca marcado não chega a nenhum tutor; marcar duas vezes não duplica', async () => {
    await connected([{ kind: 'story', externalId: 's-2' }]);
    const tokenAna = await tutorToken(slug, ana.email);
    expect(await tutorDiary(tokenAna)).toHaveLength(0);
    const item = (await status(owner)).queue[0]!;

    await ctx
      .http()
      .post(`/v1/instagram/queue/${item.id}/mark`)
      .set(...bearer(owner))
      .send({ petId: ana.rex })
      .expect(200);
    expect(await tutorDiary(tokenAna)).toHaveLength(1);
    await ctx
      .http()
      .post(`/v1/instagram/queue/${item.id}/mark`)
      .set(...bearer(owner))
      .send({ petId: ana.bidu })
      .expect(404);
    expect(await tutorDiary(tokenAna)).toHaveLength(1);
  });

  it('pet de outra creche não se marca e a fila de uma loja não aparece na outra', async () => {
    const [item] = await connected([{ kind: 'post', externalId: 'x-1' }]);
    const other = await signup(ctx);
    const outsider = await newClient(other, 'Carla', ['Thor']);
    await ctx
      .http()
      .post(`/v1/instagram/queue/${item!.id}/mark`)
      .set(...bearer(owner))
      .send({ petId: outsider.ids.Thor! })
      .expect(404);
    expect((await status(owner)).queue).toHaveLength(1);
    expect((await status(other)).queue).toHaveLength(0);
  });

  it('descartar: só a dona, e o item nunca chega ao tutor', async () => {
    const [item] = await connected([{ kind: 'post', externalId: 'x-2' }]);
    await ctx.http().delete(`/v1/instagram/queue/${item!.id}`).set(...bearer(manager)).expect(403);
    await ctx.http().delete(`/v1/instagram/queue/${item!.id}`).set(...bearer(owner)).expect(200);
    expect((await status(owner)).queue).toHaveLength(0);
    const row = await ctx.prisma.instagramImport.findUniqueOrThrow({ where: { id: item!.id } });
    expect(row.dismissedAt).not.toBeNull();
    expect(row.dismissedById).toBe(owner.user.id);
  });
});

describe('migration aditiva', () => {
  it('as tabelas existentes não ganharam coluna do Instagram', async () => {
    const cols = await ctx.prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('shops', 'users', 'pets', 'clients')
        AND column_name ILIKE '%instagram%'`;
    expect(cols).toEqual([]);
  });

  it('posts manuais do diário seguem funcionando com origin manual', async () => {
    const post = (
      await ctx
        .http()
        .post('/v1/diary')
        .set(...bearer(owner))
        .field('petIds', JSON.stringify([ana.bidu]))
        .field('caption', 'Do dia a dia')
        .attach('files', photo(900), { filename: 'a.jpg', contentType: 'image/jpeg' })
        .expect(201)
    ).body as { id: string; origin: string };
    expect(post.origin).toBe('manual');
    // A mídia de um post manual fica na pasta do próprio post no diário (não na pasta do Instagram).
    expect(ctx.media.list(`${diaryFolder(owner.shop.id)}${post.id}/`)).toHaveLength(1);
  });

  it('a fila só lista itens ainda sem post', async () => {
    const [item] = await connected([{ kind: 'post', externalId: 'z-1' }]);
    await ctx
      .http()
      .post(`/v1/instagram/queue/${item!.id}/mark`)
      .set(...bearer(owner))
      .send({ petId: ana.bidu })
      .expect(200);
    const queue: InstagramQueueItem[] = (await status(owner)).queue;
    expect(queue).toHaveLength(0);
  });
});
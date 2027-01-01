import type { AuthResponse, DiaryPost, InviteLink, TutorDiaryPost } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { FAKE_MEDIA_URL } from './fake-media-storage.js';
import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

const MB = 1024 * 1024;
const SLOW = 120_000;

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let slug: string;
let ana: { email: string; bidu: string; rex: string };
let beto: { email: string; mel: string };

/** Foto "JPEG" do tamanho pedido: começa com o cabeçalho de JPEG e o resto é enchimento. */
const photo = (size: number): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 4, 1)]);
/** Vídeo "MP4": cabeçalho ftyp e enchimento. */
const video = (size: number): Buffer =>
  Buffer.concat([
    Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]),
    Buffer.alloc(size - 12, 2),
  ]);

type Media = { body: Buffer; name: string; type: string };
const jpg = (size = 1000, name = 'foto.jpg'): Media => ({ body: photo(size), name, type: 'image/jpeg' });
const mp4 = (size = 5000): Media => ({ body: video(size), name: 'video.mp4', type: 'video/mp4' });

const postDiary = (
  session: AuthResponse,
  media: Media[],
  petIds: string[],
  extra: Record<string, string> = {},
) => {
  const req = ctx
    .http()
    .post('/v1/diary')
    .set(...bearer(session))
    .field('petIds', JSON.stringify(petIds));
  for (const [k, v] of Object.entries(extra)) req.field(k, v);
  for (const m of media) req.attach('files', m.body, { filename: m.name, contentType: m.type });
  return req;
};

const listDiary = (session: AuthResponse, query = '') =>
  ctx
    .http()
    .get(`/v1/diary${query}`)
    .set(...bearer(session));

async function newClient(session: AuthResponse, name: string, pets: string[]) {
  const email = uniqueEmail(name.toLowerCase());
  const body = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(session))
      .send({
        name,
        phone: '11999990000',
        email,
        pets: pets.map((p) => ({ name: p, species: 'cao' })),
      })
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

/**
 * Entra no portal por código. O relógio do teste fica parado e a API só manda poucos códigos por
 * e-mail a cada 15 minutos, então cada tutor entra uma vez só e o token é reaproveitado.
 */
const tutorTokens = new Map<string, string>();
async function tutorToken(shopSlug: string, email: string): Promise<string> {
  const cached = tutorTokens.get(`${shopSlug}:${email}`);
  if (cached) return cached;
  const token = await loginTutor(shopSlug, email);
  tutorTokens.set(`${shopSlug}:${email}`, token);
  return token;
}

async function loginTutor(shopSlug: string, email: string): Promise<string> {
  await ctx.http().post(`/v1/public/shops/${shopSlug}/code`).send({ email }).expect(202);
  const code = ctx.mailer.lastCode(email)!;
  const session = (
    await ctx.http().post(`/v1/public/shops/${shopSlug}/verify`).send({ email, code }).expect(200)
  ).body as { token: string };
  return session.token;
}

const tutorDiary = async (token: string, query = ''): Promise<TutorDiaryPost[]> =>
  (
    await ctx
      .http()
      .get(`/v1/tutor/diary${query}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
  ).body;

const folder = () => `shops/${owner.shop.id}/diary/`;

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  slug = await enablePortal(owner);
  const invite: InviteLink = (
    await ctx
      .http()
      .post('/v1/account/invites')
      .set(...bearer(owner))
      .send({ role: 'atendente' })
      .expect(201)
  ).body;
  attendant = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: invite.token, name: 'Cuidadora', email: uniqueEmail('cuidadora'), password: PASSWORD })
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
  ctx.clock.set(NOW);
  await ctx.prisma.shopMediaSettings.deleteMany();
  // Cada teste começa com o diário vazio (a mídia e os vínculos saem em cascata).
  await ctx.prisma.diaryPost.deleteMany();
});

describe('subir post', () => {
  it(
    'cuidadora sobe 4 fotos e 1 vídeo e marca 2 pets: o post aparece uma vez para cada tutor, com mídias e data',
    async () => {
      const res = await postDiary(
        attendant,
        [jpg(), jpg(2000, 'b.jpg'), jpg(3000, 'c.jpg'), jpg(4000, 'd.jpg'), mp4()],
        [ana.bidu, beto.mel],
        { caption: 'Dia de piscina' },
      ).expect(201);
      const post = res.body as DiaryPost;
      expect(post.media).toHaveLength(5);
      expect(post.media.map((m) => m.kind)).toEqual(['foto', 'foto', 'foto', 'foto', 'video']);
      expect(post.pets.map((p) => p.name).sort()).toEqual(['Bidu', 'Mel']);
      expect(post.author).toBe('Cuidadora');
      expect(post.day).toBe('2026-11-10');
      expect(post.caption).toBe('Dia de piscina');

      // As cinco mídias estão no bucket, sob shops/{shopId}/..., e o banco guarda a URL.
      expect(ctx.media.list(folder())).toHaveLength(5);
      for (const m of post.media) {
        expect(m.url.startsWith(`${FAKE_MEDIA_URL}/${folder()}`)).toBe(true);
        expect(ctx.media.serve(m.url)).not.toBeNull();
      }

      for (const [email, pet] of [
        [ana.email, 'Bidu'],
        [beto.email, 'Mel'],
      ] as const) {
        const posts = await tutorDiary(await tutorToken(slug, email));
        expect(posts).toHaveLength(1);
        expect(posts[0]).toMatchObject({ id: post.id, day: '2026-11-10' });
        expect(posts[0]!.media).toHaveLength(5);
        // Cada tutor só vê o pet dele no post.
        expect(posts[0]!.pets.map((p) => p.name)).toEqual([pet]);
      }
    },
    SLOW,
  );

  it('dois pets do mesmo tutor: o post aparece uma vez só', async () => {
    await postDiary(attendant, [jpg()], [ana.bidu, ana.rex]).expect(201);
    const posts = await tutorDiary(await tutorToken(slug, ana.email));
    expect(posts).toHaveLength(1);
    expect(posts[0]!.pets.map((p) => p.name).sort()).toEqual(['Bidu', 'Rex']);
  });

  it('o nome do arquivo no bucket não é adivinhável e não usa o nome enviado', async () => {
    const post = (await postDiary(attendant, [jpg(1000, 'segredo.jpg')], [ana.bidu]).expect(201))
      .body as DiaryPost;
    const key = ctx.media.keyOfUrl(post.media[0]!.url);
    expect(key).toMatch(/^shops\/[0-9a-f-]{36}\/diary\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);
    expect(key).not.toContain('segredo');
  });

  it('o tipo vem do conteúdo, não do nome nem do content-type enviado', async () => {
    const fake: Media = { body: Buffer.from('isto é um texto'), name: 'foto.jpg', type: 'image/jpeg' };
    const res = await postDiary(attendant, [fake], [ana.bidu]).expect(400);
    expect(res.body.code).toBe('INVALID_MEDIA');
    expect(ctx.media.files.size).toBe(0);
  });

  it('foto de 11 MB e a 6ª mídia são recusadas com a mensagem do limite; 10 MB e 5 mídias entram', async () => {
    const big = await postDiary(attendant, [jpg(11 * MB)], [ana.bidu]).expect(400);
    expect(big.body).toMatchObject({ code: 'INVALID_MEDIA' });
    expect(big.body.message).toContain('10 MB');

    const six = await postDiary(
      attendant,
      Array.from({ length: 6 }, (_, i) => jpg(1000, `f${i}.jpg`)),
      [ana.bidu],
    ).expect(400);
    expect(six.body.code).toBe('INVALID_MEDIA');
    expect(six.body.message).toContain('5 mídias');

    // Nada foi para o bucket nem para o banco.
    expect(ctx.media.files.size).toBe(0);
    expect(await listDiary(owner).then((r) => r.body)).toHaveLength(0);

    const ok = await postDiary(
      attendant,
      [jpg(10 * MB), jpg(), jpg(), jpg(), jpg()],
      [ana.bidu],
    ).expect(201);
    expect(ok.body.media).toHaveLength(5);
  }, SLOW);

  it('PET-233: o momento escolhido vale para todos os pets marcados e aparece no dia de cada um', async () => {
    const res = await postDiary(attendant, [jpg()], [ana.bidu, beto.mel], { moment: 'passeio' }).expect(201);
    expect((res.body as DiaryPost).moment).toBe('passeio');
    for (const [email, petId] of [
      [ana.email, ana.bidu],
      [beto.email, beto.mel],
    ] as const) {
      const day = (
        await ctx
          .http()
          .get(`/v1/tutor/diary/day?petId=${petId}`)
          .set('Authorization', `Bearer ${await tutorToken(slug, email)}`)
          .expect(200)
      ).body as { posts: { id: string; moment: string | null }[] };
      expect(day.posts).toHaveLength(1);
      expect(day.posts[0]).toMatchObject({ id: (res.body as DiaryPost).id, moment: 'passeio' });
    }
    // Pet que não foi marcado não ganha o post no dia dele.
    const rex = (
      await ctx
        .http()
        .get(`/v1/tutor/diary/day?petId=${ana.rex}`)
        .set('Authorization', `Bearer ${await tutorToken(slug, ana.email)}`)
        .expect(200)
    ).body as { posts: unknown[] };
    expect(rex.posts).toHaveLength(0);
  });

  it('PET-233: sem momento o post é o relato do dia; momento inválido é recusado e nada é gravado', async () => {
    const livre = await postDiary(attendant, [jpg()], [ana.bidu]).expect(201);
    expect((livre.body as DiaryPost).moment).toBeNull();
    const vazio = await postDiary(attendant, [jpg()], [ana.bidu], { moment: '' }).expect(201);
    expect((vazio.body as DiaryPost).moment).toBeNull();
    const before = ctx.media.files.size;
    const ruim = await postDiary(attendant, [jpg()], [ana.bidu], { moment: 'banho' }).expect(400);
    expect(JSON.stringify(ruim.body)).toContain('Momento inválido');
    expect(ctx.media.files.size).toBe(before);
    const lista = (await listDiary(attendant).expect(200)).body as DiaryPost[];
    expect(lista).toHaveLength(2);
  });

  it('exige pelo menos um pet e um arquivo', async () => {
    await postDiary(attendant, [jpg()], []).expect(400);
    await postDiary(attendant, [], [ana.bidu]).expect(400);
    expect(ctx.media.files.size).toBe(0);
  });

  it('pet de outra loja é recusado e nada é gravado', async () => {
    const other = await signup(ctx);
    const outsider = await newClient(other, 'Carla', ['Thor']);
    await postDiary(attendant, [jpg()], [outsider.ids.Thor!]).expect(404);
    await postDiary(attendant, [jpg()], [ana.bidu, outsider.ids.Thor!]).expect(404);
    expect(ctx.media.files.size).toBe(0);
  });

  it('sem login não sobe; R2 fora do ar responde 503 e não deixa post nem arquivo', async () => {
    await ctx
      .http()
      .post('/v1/diary')
      .field('petIds', JSON.stringify([ana.bidu]))
      .attach('files', photo(1000), { filename: 'a.jpg', contentType: 'image/jpeg' })
      .expect(401);
    ctx.media.failPut = true;
    const res = await postDiary(attendant, [jpg(), jpg()], [ana.bidu]).expect(503);
    expect(res.body.code).toBe('STORAGE_UNAVAILABLE');
    expect(await listDiary(owner).then((r) => r.body)).toHaveLength(0);
    ctx.media.failPut = false;
    ctx.media.ready = false;
    await postDiary(attendant, [jpg()], [ana.bidu]).expect(503);
  });

  it('o post guarda quem subiu', async () => {
    const post = (await postDiary(owner, [jpg()], [ana.bidu]).expect(201)).body as DiaryPost;
    const row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.authorId).toBe(owner.user.id);
    expect(row.deletedAt).toBeNull();
  });
});

describe('limites por creche', () => {
  it('limite de vídeo de 100 para 150 MB vale só para essa creche', async () => {
    const other = await signup(ctx);
    const otherClient = await newClient(other, 'Dani', ['Luna']);
    expect((await ctx.http().get('/v1/diary/settings').set(...bearer(owner)).expect(200)).body).toMatchObject({
      limits: { maxPhotoBytes: 10 * MB, maxVideoBytes: 100 * MB, maxPerPost: 5 },
    });

    // Vídeo de 101 MB: acima do padrão, recusado
    const refused = await postDiary(attendant, [mp4(101 * MB)], [ana.bidu]).expect(400);
    expect(refused.body.message).toContain('100 MB');

    await ctx.prisma.shopMediaSettings.create({
      data: { shopId: owner.shop.id, maxVideoBytes: 150 * MB },
    });
    expect(
      (await ctx.http().get('/v1/diary/settings').set(...bearer(owner)).expect(200)).body.limits,
    ).toMatchObject({ maxVideoBytes: 150 * MB, maxPhotoBytes: 10 * MB, maxPerPost: 5 });
    expect(
      (await ctx.http().get('/v1/diary/settings').set(...bearer(other)).expect(200)).body.limits,
    ).toMatchObject({ maxVideoBytes: 100 * MB });

    await postDiary(attendant, [mp4(101 * MB)], [ana.bidu]).expect(201);
    // A outra creche segue no padrão
    const still = await postDiary(other, [mp4(101 * MB)], [otherClient.ids.Luna!]).expect(400);
    expect(still.body.message).toContain('100 MB');
  }, SLOW);

  it('a quantidade por post também é configurável por creche', async () => {
    await ctx.prisma.shopMediaSettings.create({ data: { shopId: owner.shop.id, maxPerPost: 2 } });
    const res = await postDiary(attendant, [jpg(), jpg(), jpg()], [ana.bidu]).expect(400);
    expect(res.body.message).toContain('2 mídias');
    await postDiary(attendant, [jpg(), jpg()], [ana.bidu]).expect(201);
  });

  it('não existe rota para o dono mudar os limites', async () => {
    await ctx.http().patch('/v1/diary/settings').set(...bearer(owner)).send({ maxVideoBytes: 1 }).expect(404);
    await ctx.http().put('/v1/diary/settings').set(...bearer(owner)).send({ maxVideoBytes: 1 }).expect(404);
  });
});

describe('apagar post', () => {
  it('apaga o registro e o arquivo: a URL deixa de servir e o diário do tutor para de listar', async () => {
    const post = (await postDiary(attendant, [jpg(), mp4()], [ana.bidu]).expect(201)).body as DiaryPost;
    const token = await tutorToken(slug, ana.email);
    expect(await tutorDiary(token)).toHaveLength(1);
    expect(post.media.every((m) => ctx.media.serve(m.url) !== null)).toBe(true);

    await ctx
      .http()
      .delete(`/v1/diary/${post.id}`)
      .set(...bearer(owner))
      .expect(204);

    expect(post.media.every((m) => ctx.media.serve(m.url) === null)).toBe(true);
    expect(await tutorDiary(token)).toHaveLength(0);
    expect(await listDiary(owner).then((r) => r.body)).toHaveLength(0);

    // Quem apagou e quando ficam no registro; a limpeza do R2 também.
    const row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.deletedById).toBe(owner.user.id);
    expect(row.deletedAt).not.toBeNull();
    expect(row.purgedAt).not.toBeNull();
    await ctx.http().delete(`/v1/diary/${post.id}`).set(...bearer(owner)).expect(404);
  });

  it('qualquer funcionário apaga, inclusive post de outra pessoa', async () => {
    const post = (await postDiary(owner, [jpg()], [ana.bidu]).expect(201)).body as DiaryPost;
    await ctx.http().delete(`/v1/diary/${post.id}`).set(...bearer(attendant)).expect(204);
    const row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.deletedById).toBe(attendant.user.id);
  });

  it('o post sai do diário antes do arquivo; se o R2 falhar, tenta de novo e a rotina termina o serviço', async () => {
    const post = (await postDiary(attendant, [jpg(), jpg()], [ana.bidu]).expect(201)).body as DiaryPost;
    // Falha as 3 tentativas da primeira mídia: o arquivo fica no bucket, mas o post já saiu.
    ctx.media.failRemoveTimes = 3;
    await ctx.http().delete(`/v1/diary/${post.id}`).set(...bearer(owner)).expect(204);
    expect(await listDiary(owner).then((r) => r.body)).toHaveLength(0);
    expect(await tutorDiary(await tutorToken(slug, ana.email))).toHaveLength(0);
    expect(ctx.media.removeCalls).toBeGreaterThanOrEqual(4);
    let row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.purgedAt).toBeNull();
    expect(ctx.media.list(folder()).length).toBeGreaterThan(0);

    const { DiaryService } = await import('../src/modules/diary/diary.service.js');
    const done = await ctx.app.get(DiaryService).retryPurges();
    expect(done).toBeGreaterThanOrEqual(1);
    row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.purgedAt).not.toBeNull();
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(0);
  }, SLOW);

  it('uma falha passageira na exclusão se resolve na nova tentativa, sem esperar a rotina', async () => {
    const post = (await postDiary(attendant, [jpg()], [ana.bidu]).expect(201)).body as DiaryPost;
    ctx.media.failRemoveTimes = 1;
    await ctx.http().delete(`/v1/diary/${post.id}`).set(...bearer(owner)).expect(204);
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(0);
    const row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.purgedAt).not.toBeNull();
  });

  it('post de outra creche não se apaga', async () => {
    const other = await signup(ctx);
    const post = (await postDiary(attendant, [jpg()], [ana.bidu]).expect(201)).body as DiaryPost;
    await ctx.http().delete(`/v1/diary/${post.id}`).set(...bearer(other)).expect(404);
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(1);
    expect(await listDiary(owner).then((r) => r.body)).toHaveLength(1);
  });
});

describe('tirar pet do post', () => {
  it('mantém o post enquanto houver pet ligado; com o último pet, o arquivo também sai', async () => {
    const post = (await postDiary(attendant, [jpg(), jpg()], [ana.bidu, beto.mel]).expect(201))
      .body as DiaryPost;
    const tokenAna = await tutorToken(slug, ana.email);
    const tokenBeto = await tutorToken(slug, beto.email);

    const first = await ctx
      .http()
      .delete(`/v1/diary/${post.id}/pets/${ana.bidu}`)
      .set(...bearer(attendant))
      .expect(200);
    expect(first.body).toEqual({ postDeleted: false });
    expect(await tutorDiary(tokenAna)).toHaveLength(0);
    expect(await tutorDiary(tokenBeto)).toHaveLength(1);
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(2);
    expect(await listDiary(owner).then((r) => r.body[0].pets)).toEqual([{ id: beto.mel, name: 'Mel', species: 'cao', breed: '' }]);

    const last = await ctx
      .http()
      .delete(`/v1/diary/${post.id}/pets/${beto.mel}`)
      .set(...bearer(owner))
      .expect(200);
    expect(last.body).toEqual({ postDeleted: true });
    expect(await tutorDiary(tokenBeto)).toHaveLength(0);
    expect(await listDiary(owner).then((r) => r.body)).toHaveLength(0);
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(0);
    const row = await ctx.prisma.diaryPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.deletedById).toBe(owner.user.id);
    expect(row.purgedAt).not.toBeNull();
  });

  it('tirar só o vínculo não apaga arquivo; pet que não está no post dá 404', async () => {
    const post = (await postDiary(attendant, [jpg()], [ana.bidu, ana.rex]).expect(201)).body as DiaryPost;
    await ctx.http().delete(`/v1/diary/${post.id}/pets/${beto.mel}`).set(...bearer(owner)).expect(404);
    await ctx.http().delete(`/v1/diary/${post.id}/pets/${ana.rex}`).set(...bearer(owner)).expect(200);
    expect(ctx.media.removeCalls).toBe(0);
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(1);
  });

  it('duas retiradas ao mesmo tempo não deixam post sem pet', async () => {
    const post = (await postDiary(attendant, [jpg()], [ana.bidu, ana.rex]).expect(201)).body as DiaryPost;
    const results = await Promise.all(
      [ana.bidu, ana.rex].map((petId) =>
        ctx.http().delete(`/v1/diary/${post.id}/pets/${petId}`).set(...bearer(owner)),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(results.filter((r) => r.body.postDeleted)).toHaveLength(1);
    expect(ctx.media.list(`${folder()}${post.id}/`)).toHaveLength(0);
  });
});

describe('isolamento', () => {
  it('tutor de outra creche ou do pet errado não vê nenhum post (portal e API)', async () => {
    const post = (await postDiary(attendant, [jpg()], [ana.bidu]).expect(201)).body as DiaryPost;

    // Outro tutor da mesma creche, com outro pet
    expect(await tutorDiary(await tutorToken(slug, beto.email))).toHaveLength(0);

    // Tutor de outra creche
    const other = await signup(ctx);
    const otherSlug = await enablePortal(other);
    const stranger = await newClient(other, 'Eva', ['Nina']);
    const strangerToken = await tutorToken(otherSlug, stranger.email);
    expect(await tutorDiary(strangerToken)).toHaveLength(0);
    // Pedir o pet de outra pessoa pelo filtro também volta vazio
    expect(await tutorDiary(strangerToken, `?petId=${ana.bidu}`)).toHaveLength(0);
    expect(await tutorDiary(await tutorToken(slug, beto.email), `?petId=${ana.bidu}`)).toHaveLength(0);

    // O dono do pet vê, também pelo filtro do pet dele
    const mine = await tutorDiary(await tutorToken(slug, ana.email), `?petId=${ana.bidu}`);
    expect(mine.map((p) => p.id)).toEqual([post.id]);

    // A lista da equipe é só da loja
    expect(await listDiary(other).then((r) => r.body)).toHaveLength(0);
  });

  it('o token da creche não abre o diário do tutor e o do tutor não abre o da creche', async () => {
    await ctx.http().get('/v1/tutor/diary').set(...bearer(owner)).expect(401);
    const token = await tutorToken(slug, ana.email);
    await ctx.http().get('/v1/diary').set('Authorization', `Bearer ${token}`).expect(401);
    await ctx.http().get('/v1/tutor/diary').expect(401);
  });

  it('o tutor só lê: não há rota de escrita no portal', async () => {
    const post = (await postDiary(attendant, [jpg()], [ana.bidu]).expect(201)).body as DiaryPost;
    const token = await tutorToken(slug, ana.email);
    await ctx.http().post('/v1/tutor/diary').set('Authorization', `Bearer ${token}`).send({}).expect(404);
    await ctx.http().delete(`/v1/tutor/diary/${post.id}`).set('Authorization', `Bearer ${token}`).expect(404);
    await ctx.http().delete(`/v1/diary/${post.id}`).set('Authorization', `Bearer ${token}`).expect(401);
  });
});

describe('migration aditiva', () => {
  it('as tabelas existentes não ganharam coluna do diário', async () => {
    const cols = await ctx.prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('shops', 'users', 'pets', 'clients')
        AND (column_name ILIKE '%diary%' OR column_name ILIKE '%media%')`;
    expect(cols).toEqual([]);
  });
});

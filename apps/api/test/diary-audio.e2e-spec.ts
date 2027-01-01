import type { AuthResponse, DiaryMedia, DiaryPost, DiarySettings, InviteLink, TranscriptionSettings, TutorPetDay } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DiaryService } from '../src/modules/diary/diary.service.js';
import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

const SLOW = 120_000;

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let otherOwner: AuthResponse;
let slug: string;
let mel: { email: string; id: string };
let otherPet: string;

/** Áudio "WebM": cabeçalho EBML e enchimento (o servidor só confere o começo do arquivo). */
const webm = (size = 40_000): Buffer =>
  Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(size - 4, 3)]);

const postAudio = (session: AuthResponse, petIds: string[], audio: Buffer | null = webm(), extra: { files?: boolean } = {}) => {
  const req = ctx
    .http()
    .post('/v1/diary')
    .set(...bearer(session))
    .field('petIds', JSON.stringify(petIds));
  if (audio) req.attach('audio', audio, { filename: 'gravacao.webm', contentType: 'audio/webm' });
  if (extra.files) {
    req.attach('files', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(996, 1)]), {
      filename: 'foto.jpg',
      contentType: 'image/jpeg',
    });
  }
  return req;
};

const setTranscription = (session: AuthResponse, body: Record<string, unknown>) =>
  ctx
    .http()
    .put('/v1/diary/transcription')
    .set(...bearer(session))
    .send(body);

/** Espera as transcrições em segundo plano terminarem. */
const settle = () => ctx.app.get(DiaryService).idle();

/** A mídia de um post como a equipe vê no diário (posição 0 = primeira). */
async function mediaOf(session: AuthResponse, postId: string, index = 0): Promise<DiaryMedia> {
  const list = (await ctx.http().get('/v1/diary').set(...bearer(session)).expect(200)).body as DiaryPost[];
  return list.find((p) => p.id === postId)!.media[index]!;
}

const enable = async (session: AuthResponse) =>
  setTranscription(session, { enabled: true, acceptNotice: true }).expect(200);

async function newClient(session: AuthResponse, name: string, pet: string) {
  const email = uniqueEmail(name.toLowerCase());
  const body = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(session))
      .send({ name, phone: '11999990000', email, pets: [{ name: pet, species: 'cao' }] })
      .expect(201)
  ).body as { pets: { id: string }[] };
  return { email, id: body.pets[0]!.id };
}

/** O relógio do teste fica parado e a API limita códigos por e-mail: o tutor entra uma vez só. */
const tutorTokens = new Map<string, string>();

async function tutorDay(email: string, petId: string): Promise<TutorPetDay> {
  let token = tutorTokens.get(email);
  if (!token) {
    await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
    const code = ctx.mailer.lastCode(email)!;
    token = ((await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)).body as { token: string }).token;
    tutorTokens.set(email, token);
  }
  return (
    await ctx
      .http()
      .get(`/v1/tutor/diary/day?petId=${petId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
  ).body;
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  otherOwner = await signup(ctx);
  slug = `creche-${owner.shop.id.slice(0, 8)}`;
  await ctx
    .http()
    .patch('/v1/account/booking')
    .set(...bearer(owner))
    .send({ slug, bookingEnabled: true })
    .expect(200);
  const invite: InviteLink = (
    await ctx.http().post('/v1/account/invites').set(...bearer(owner)).send({ role: 'atendente' }).expect(201)
  ).body;
  attendant = (
    await ctx
      .http()
      .post('/v1/auth/invites/accept')
      .send({ token: invite.token, name: 'Cuidadora', email: uniqueEmail('cuidadora'), password: PASSWORD })
      .expect(201)
  ).body;
  mel = await newClient(owner, 'Beto', 'Mel');
  otherPet = (await newClient(otherOwner, 'Carla', 'Luna')).id;
}, SLOW);
afterAll(async () => ctx.app.close());
beforeEach(async () => {
  ctx.media.reset();
  ctx.transcriber.reset();
  ctx.clock.set(NOW);
  await ctx.prisma.diaryPost.deleteMany();
  await ctx.prisma.shop.updateMany({
    data: { transcriptionEnabled: false, transcriptionAcceptedAt: null, transcriptionAcceptedById: null },
  });
});

describe('áudio com transcrição (PET-234)', () => {
  it('com a chave e o recurso ligado, a cuidadora grava 40 s e o tutor ouve e lê o texto no dia da Mel', async () => {
    await enable(owner);
    const res = await postAudio(attendant, [mel.id]).expect(201);
    const audio = (res.body as DiaryPost).media[0]!;
    expect(audio.kind).toBe('audio');
    expect(audio.contentType).toBe('audio/webm');
    // A resposta sai na hora, com o áudio pendente; o texto chega quando a transcrição termina.
    expect(audio.transcriptState).toBe('pendente');
    await settle();
    const done = await mediaOf(attendant, (res.body as DiaryPost).id);
    expect(done.transcriptState).toBe('pronta');
    expect(done.transcript).toBe('Mel comeu tudo e brincou muito no parque.');
    expect(ctx.transcriber.calls).toBe(1);
    expect(ctx.media.serve(audio.url)).not.toBeNull();

    const day = await tutorDay(mel.email, mel.id);
    const media = day.posts[0]!.media[0]!;
    expect(media.kind).toBe('audio');
    expect(media.url).toBe(audio.url);
    expect(media.transcript).toBe('Mel comeu tudo e brincou muito no parque.');
  }, SLOW);

  it('com o recurso desligado o áudio fica salvo e ouvível, sem texto, e o serviço recebe 0 chamadas', async () => {
    const res = await postAudio(attendant, [mel.id]).expect(201);
    const audio = (res.body as DiaryPost).media[0]!;
    expect(audio.transcriptState).toBe('nenhuma');
    expect(audio.transcript).toBeNull();
    expect(ctx.media.serve(audio.url)).not.toBeNull();
    expect(ctx.transcriber.calls).toBe(0);
  }, SLOW);

  it('sem a chave no servidor, mesmo com o recurso ligado, só guarda o áudio', async () => {
    await enable(owner);
    ctx.transcriber.ready = false;
    const res = await postAudio(attendant, [mel.id]).expect(201);
    expect((res.body as DiaryPost).media[0]!.transcriptState).toBe('nenhuma');
    expect(ctx.transcriber.calls).toBe(0);
  }, SLOW);

  it('só o dono liga sem a chave? Não: sem a chave no servidor, ligar responde 409', async () => {
    ctx.transcriber.ready = false;
    const res = await setTranscription(owner, { enabled: true, acceptNotice: true }).expect(409);
    expect(res.body.code).toBe('TRANSCRIPTION_UNAVAILABLE');
  }, SLOW);

  it('duas creches: a A liga, a B continua desligada e só os áudios da A vão ao serviço', async () => {
    await enable(owner);
    await postAudio(attendant, [mel.id]).expect(201);
    await settle();
    expect(ctx.transcriber.calls).toBe(1);
    const res = await postAudio(otherOwner, [otherPet]).expect(201);
    expect((res.body as DiaryPost).media[0]!.transcriptState).toBe('nenhuma');
    expect(ctx.transcriber.calls).toBe(1);
    const a = (await ctx.http().get('/v1/diary/settings').set(...bearer(owner)).expect(200)).body as DiarySettings;
    const b = (await ctx.http().get('/v1/diary/settings').set(...bearer(otherOwner)).expect(200)).body as DiarySettings;
    expect(a.transcription.enabled).toBe(true);
    expect(b.transcription.enabled).toBe(false);
  }, SLOW);

  it('atendente tenta ligar e recebe 403; o dono só liga depois de confirmar o aviso, e o aceite fica gravado', async () => {
    await setTranscription(attendant, { enabled: true, acceptNotice: true }).expect(403);
    await setTranscription(attendant, { enabled: false }).expect(403);

    // Sem confirmar o aviso, não liga.
    await setTranscription(owner, { enabled: true }).expect(400);
    await setTranscription(owner, { enabled: true, acceptNotice: false }).expect(400);
    const antes = (await ctx.http().get('/v1/diary/settings').set(...bearer(owner)).expect(200)).body as DiarySettings;
    expect(antes.transcription).toMatchObject({ available: true, enabled: false, acceptedAt: null, acceptedBy: null });

    const res = await setTranscription(owner, { enabled: true, acceptNotice: true }).expect(200);
    const t = res.body as TranscriptionSettings;
    expect(t.enabled).toBe(true);
    expect(t.acceptedAt).toBe(new Date(NOW).toISOString());
    expect(t.acceptedBy).toBe(owner.user.name);
    const shop = await ctx.prisma.shop.findUniqueOrThrow({ where: { id: owner.shop.id } });
    expect(shop.transcriptionAcceptedById).toBe(owner.user.id);

    // Desligar não pede aviso.
    const off = (await setTranscription(owner, { enabled: false }).expect(200)).body as TranscriptionSettings;
    expect(off.enabled).toBe(false);
  }, SLOW);

  it('com o serviço lento o POST volta logo com o áudio pendente, sem esperar a transcrição', async () => {
    await enable(owner);
    let release!: () => void;
    ctx.transcriber.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const res = await postAudio(attendant, [mel.id]).expect(201);
    const post = res.body as DiaryPost;
    expect(post.media[0]!.transcriptState).toBe('pendente');
    // O serviço ainda não respondeu e o texto ainda não existe.
    expect((await mediaOf(attendant, post.id)).transcript).toBeNull();
    // O tutor já vê o áudio, sem texto.
    const day = await tutorDay(mel.email, mel.id);
    expect(day.posts[0]!.media[0]!.transcriptState).toBe('pendente');
    expect(day.posts[0]!.media[0]!.transcript).toBeNull();
    release();
    await settle();
    expect((await mediaOf(attendant, post.id)).transcriptState).toBe('pronta');
  }, SLOW);

  it('áudio pendente há mais de 10 minutos (processo que caiu) passa a "falhou"', async () => {
    await enable(owner);
    let release!: () => void;
    ctx.transcriber.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const post = (await postAudio(attendant, [mel.id]).expect(201)).body as DiaryPost;
    const id = post.media[0]!.id;
    const service = ctx.app.get(DiaryService);
    // Recém-publicado: não mexe.
    expect(await service.expireStaleTranscriptions()).toBe(0);
    await ctx.prisma.diaryMedia.update({ where: { id }, data: { createdAt: new Date('2020-01-01T00:00:00Z') } });
    expect(await service.expireStaleTranscriptions()).toBe(1);
    expect((await mediaOf(attendant, post.id)).transcriptState).toBe('falhou');
    // Solta a chamada presa para não deixar trabalho pendurado nos outros testes.
    release();
    await settle();
  }, SLOW);

  it('com o serviço fora do ar o post sai, o estado fica "falhou" e há uma nova tentativa só', async () => {
    await enable(owner);
    ctx.transcriber.down = true;
    const res = await postAudio(attendant, [mel.id], webm(), { files: true }).expect(201);
    const post = res.body as DiaryPost;
    expect(post.media.map((m) => m.kind)).toEqual(['foto', 'audio']);
    expect(post.media[1]!.transcriptState).toBe('pendente');
    await settle();
    const failed = await mediaOf(attendant, post.id, 1);
    expect(failed.transcriptState).toBe('falhou');
    expect(failed.transcript).toBeNull();
    expect(ctx.transcriber.calls).toBe(2);
    expect(ctx.media.serve(post.media[1]!.url)).not.toBeNull();
    // Nenhuma tela quebra: o dia aberto do tutor continua respondendo 200.
    const day = await tutorDay(mel.email, mel.id);
    expect(day.posts).toHaveLength(1);
  }, SLOW);

  it('a equipe corrige o texto; texto vazio, áudio sem texto e outra creche são recusados', async () => {
    await enable(owner);
    const post = (await postAudio(attendant, [mel.id]).expect(201)).body as DiaryPost;
    await settle();
    const id = post.media[0]!.id;
    const edited = await ctx
      .http()
      .patch(`/v1/diary/media/${id}/transcript`)
      .set(...bearer(attendant))
      .send({ transcript: 'A Mel comeu tudo.' })
      .expect(200);
    expect(edited.body.transcript).toBe('A Mel comeu tudo.');
    const day = await tutorDay(mel.email, mel.id);
    expect(day.posts[0]!.media[0]!.transcript).toBe('A Mel comeu tudo.');

    await ctx.http().patch(`/v1/diary/media/${id}/transcript`).set(...bearer(attendant)).send({ transcript: '  ' }).expect(400);
    await ctx.http().patch(`/v1/diary/media/${id}/transcript`).set(...bearer(otherOwner)).send({ transcript: 'x' }).expect(404);

    await setTranscription(owner, { enabled: false }).expect(200);
    const plain = (await postAudio(attendant, [mel.id]).expect(201)).body as DiaryPost;
    await ctx
      .http()
      .patch(`/v1/diary/media/${plain.media[0]!.id}/transcript`)
      .set(...bearer(attendant))
      .send({ transcript: 'x' })
      .expect(409);
  }, SLOW);

  it('o áudio segue os limites de mídia da creche e só aceita áudio de verdade', async () => {
    await ctx.prisma.shopMediaSettings.upsert({
      where: { shopId: owner.shop.id },
      create: { shopId: owner.shop.id, maxPhotoBytes: 1000 },
      update: { maxPhotoBytes: 1000 },
    });
    const big = await postAudio(attendant, [mel.id], webm(5000)).expect(400);
    expect(big.body.code).toBe('INVALID_MEDIA');
    await ctx.prisma.shopMediaSettings.deleteMany();
    const fake = await postAudio(attendant, [mel.id], Buffer.alloc(500, 7)).expect(400);
    expect(fake.body.code).toBe('INVALID_MEDIA');
    expect(ctx.media.list(`shops/${owner.shop.id}/diary/`)).toHaveLength(0);
    expect(ctx.transcriber.calls).toBe(0);
  }, SLOW);

  it('post sem nenhuma mídia continua recusado', async () => {
    await postAudio(attendant, [mel.id], null).expect(400);
  }, SLOW);

  it('o áudio sai junto com o post: apagar o post apaga o arquivo do bucket', async () => {
    const post = (await postAudio(attendant, [mel.id]).expect(201)).body as DiaryPost;
    expect(ctx.media.list(`shops/${owner.shop.id}/diary/`)).toHaveLength(1);
    await ctx.http().delete(`/v1/diary/${post.id}`).set(...bearer(attendant)).expect(204);
    expect(ctx.media.list(`shops/${owner.shop.id}/diary/`)).toHaveLength(0);
  }, SLOW);
});

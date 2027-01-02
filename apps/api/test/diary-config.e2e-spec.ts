import type {
  AuthResponse,
  Client,
  DiaryConfig,
  DiaryConfigReview,
  DiaryConfigState,
  DiaryPost,
  DiarySettings,
  DiarySummary,
  InviteLink,
  TutorPetDay,
} from '@petsystem/contracts';
import { DIARY_CONFIG_DEFAULT } from '@petsystem/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiaryService } from '../src/modules/diary/diary.service.js';
import { bearer, createTestApp, type Ctx, NOW, PASSWORD, signup, uniqueEmail } from './helpers.js';

// Resumo do dia e configuração de momentos e áudio (PET-236, telas 04 e 18).

const SLOW = 120_000;

let ctx: Ctx;
let owner: AuthResponse;
let attendant: AuthResponse;
let otherOwner: AuthResponse;
let slug: string;
let mel: { email: string; id: string };
let thor: { email: string; id: string };
let serviceId: string;
let crecheId: string;

const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(996, 1)]);
const webm = (): Buffer => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(39_996, 3)]);

const post = (session: AuthResponse, petIds: string[], opts: { moment?: string; audio?: boolean; photo?: boolean } = {}) => {
  const req = ctx
    .http()
    .post('/v1/diary')
    .set(...bearer(session))
    .field('petIds', JSON.stringify(petIds));
  if (opts.moment) req.field('moment', opts.moment);
  if (opts.audio) req.attach('audio', webm(), { filename: 'gravacao.webm', contentType: 'audio/webm' });
  if (opts.photo !== false) req.attach('files', jpeg(), { filename: 'foto.jpg', contentType: 'image/jpeg' });
  return req;
};

const config = (session: AuthResponse) => ctx.http().get('/v1/diary/config').set(...bearer(session));
const review = (session: AuthResponse, next: Partial<DiaryConfig>) =>
  ctx
    .http()
    .post('/v1/diary/config/review')
    .set(...bearer(session))
    .send({ config: { ...DIARY_CONFIG_DEFAULT, ...next } });
const save = (session: AuthResponse, next: Partial<DiaryConfig>, reviewed: string[]) =>
  ctx
    .http()
    .put('/v1/diary/config')
    .set(...bearer(session))
    .send({ config: { ...DIARY_CONFIG_DEFAULT, ...next }, reviewed });

/** Passa pelo passo de conferir e grava. */
async function apply(session: AuthResponse, next: Partial<DiaryConfig>) {
  const r = (await review(session, next).expect(200)).body as DiaryConfigReview;
  return save(session, next, r.changes.map((c) => c.key)).expect(200);
}

const summary = async (session: AuthResponse): Promise<DiarySummary> =>
  (await ctx.http().get('/v1/diary/summary').set(...bearer(session)).expect(200)).body;

async function newClient(session: AuthResponse, name: string, pet: string) {
  const email = uniqueEmail(name.toLowerCase());
  const body = (
    await ctx
      .http()
      .post('/v1/clients')
      .set(...bearer(session))
      .send({ name, phone: '11999990000', email, pets: [{ name: pet, species: 'cao' }] })
      .expect(201)
  ).body as Client;
  return { email, id: body.pets[0]!.id };
}

const tutorTokens = new Map<string, string>();
async function tutorDay(email: string, petId: string): Promise<TutorPetDay> {
  let token = tutorTokens.get(email);
  if (!token) {
    await ctx.http().post(`/v1/public/shops/${slug}/code`).send({ email }).expect(202);
    const code = ctx.mailer.lastCode(email)!;
    token = ((await ctx.http().post(`/v1/public/shops/${slug}/verify`).send({ email, code }).expect(200)).body as { token: string }).token;
    tutorTokens.set(email, token);
  }
  return (await ctx.http().get(`/v1/tutor/diary/day?petId=${petId}`).set('Authorization', `Bearer ${token}`).expect(200)).body;
}

beforeAll(async () => {
  ctx = await createTestApp();
  owner = await signup(ctx);
  otherOwner = await signup(ctx);
  slug = `cfg-${owner.shop.id.slice(0, 8)}`;
  await ctx.http().patch('/v1/account/booking').set(...bearer(owner)).send({ slug, bookingEnabled: true }).expect(200);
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
  thor = await newClient(owner, 'Rita', 'Thor');
  serviceId = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name: 'Banho', category: 'servico', price: 5000, cost: 1500, stock: null, durationMinutes: 60, performerRole: 'banho' })
      .expect(201)
  ).body.id;
  crecheId = (
    await ctx
      .http()
      .post('/v1/products')
      .set(...bearer(owner))
      .send({ name: 'Creche dia', category: 'servico', price: 8000, cost: 0, stock: null, durationMinutes: 600, occupiesSlot: true, serviceLine: 'creche' })
      .expect(201)
  ).body.id;
}, SLOW);
afterAll(async () => ctx.app.close());
beforeEach(async () => {
  ctx.media.reset();
  ctx.transcriber.reset();
  ctx.clock.set(NOW);
  await ctx.prisma.diaryPost.deleteMany();
  await ctx.prisma.appointment.deleteMany({ where: { shopId: owner.shop.id } });
  await ctx.prisma.shopDiaryConfig.deleteMany();
  await ctx.prisma.shop.updateMany({
    data: { transcriptionEnabled: false, transcriptionAcceptedAt: null, transcriptionAcceptedById: null },
  });
});

describe('configuração de momentos e áudio (tela 18)', () => {
  it('uma creche nova abre a configuração com o padrão ligado, sem nada salvo', async () => {
    expect(await ctx.prisma.shopDiaryConfig.count({ where: { shopId: owner.shop.id } })).toBe(0);
    const state = (await config(owner).expect(200)).body as DiaryConfigState;
    expect(state.config).toEqual(DIARY_CONFIG_DEFAULT);
    expect(Object.values(state.config).every(Boolean)).toBe(true);
    expect(state.offSince).toEqual({});
    const settings = (await ctx.http().get('/v1/diary/settings').set(...bearer(owner)).expect(200)).body as DiarySettings;
    expect(settings.config).toEqual(DIARY_CONFIG_DEFAULT);
    // Abrir a tela não grava linha.
    expect(await ctx.prisma.shopDiaryConfig.count({ where: { shopId: owner.shop.id } })).toBe(0);
    // Uma creche nova sem áudio ligado ainda aceita momento e áudio.
    await post(owner, [mel.id], { moment: 'esteira', audio: true }).expect(201);
  }, SLOW);

  it('o passo de conferir mostra o que muda e não grava', async () => {
    const r = (await review(owner, { momentEsteira: false, audioTutorListens: false }).expect(200)).body as DiaryConfigReview;
    expect(r.changes.map((c) => c.key)).toEqual(['momentEsteira', 'audioTutorListens']);
    expect(r.changes[0]).toMatchObject({ label: 'Esteira e adestramento', from: true, to: false });
    expect(await ctx.prisma.shopDiaryConfig.count()).toBe(0);
  });

  it('salvar sem conferir, ou com a conferência de outra mudança, não grava nada', async () => {
    const res = await save(owner, { momentEsteira: false }, []).expect(409);
    expect(res.body.code).toBe('DIARY_CONFIG_NOT_REVIEWED');
    await save(owner, { momentEsteira: false }, ['momentAlmoco']).expect(409);
    await save(owner, { momentEsteira: false }, ['momentEsteira', 'momentAlmoco']).expect(409);
    // Corpo sem a lista da conferência é recusado na validação.
    await ctx.http().put('/v1/diary/config').set(...bearer(owner)).send({ config: DIARY_CONFIG_DEFAULT }).expect(400);
    expect(await ctx.prisma.shopDiaryConfig.count()).toBe(0);
    expect(((await config(owner).expect(200)).body as DiaryConfigState).config).toEqual(DIARY_CONFIG_DEFAULT);
  });

  it('sem mudança não há o que salvar', async () => {
    await save(owner, {}, []).expect(400);
  });

  it('depois da conferência grava, guarda quando foi desligado e religar limpa a data', async () => {
    const state = (await apply(owner, { momentEsteira: false })).body as DiaryConfigState;
    expect(state.config.momentEsteira).toBe(false);
    expect(state.config.momentPasseio).toBe(true);
    expect(state.offSince.momentEsteira).toBe(new Date(NOW).toISOString());
    const again = (await apply(owner, {})).body as DiaryConfigState;
    expect(again.config).toEqual(DIARY_CONFIG_DEFAULT);
    expect(again.offSince).toEqual({});
  });

  it('se o salvamento falhar, continua valendo a configuração anterior', async () => {
    await apply(owner, { momentAlmoco: false });
    const spy = vi.spyOn(ctx.prisma.shopDiaryConfig, 'upsert').mockRejectedValueOnce(new Error('banco fora'));
    const next = { momentAlmoco: false, momentEsteira: false };
    const r = (await review(owner, next).expect(200)).body as DiaryConfigReview;
    const res = await save(owner, next, r.changes.map((c) => c.key));
    spy.mockRestore();
    expect(res.status).toBeGreaterThanOrEqual(500);
    const state = (await config(owner).expect(200)).body as DiaryConfigState;
    expect(state.config.momentAlmoco).toBe(false);
    expect(state.config.momentEsteira).toBe(true);
  });

  it('a atendente vê a configuração mas não confere nem salva; o dono da outra creche não mexe nesta', async () => {
    await config(attendant).expect(200);
    await review(attendant, { momentEsteira: false }).expect(403);
    await save(attendant, { momentEsteira: false }, ['momentEsteira']).expect(403);
    await apply(otherOwner, { momentEsteira: false });
    expect(((await config(owner).expect(200)).body as DiaryConfigState).config.momentEsteira).toBe(true);
  });

  it('momento desligado vale só para registros novos: o que já foi gravado continua aparecendo', async () => {
    const old = (await post(attendant, [mel.id], { moment: 'esteira' }).expect(201)).body as DiaryPost;
    await apply(owner, { momentEsteira: false });
    const res = await post(attendant, [mel.id], { moment: 'esteira' }).expect(400);
    expect(res.body.code).toBe('DIARY_OPTION_OFF');
    expect(res.body.message).toContain('Esteira');
    await post(attendant, [mel.id], { moment: 'passeio' }).expect(201);
    await post(attendant, [mel.id]).expect(201); // relato do dia segue livre
    const list = (await ctx.http().get('/v1/diary').set(...bearer(attendant)).expect(200)).body as DiaryPost[];
    expect(list.find((p) => p.id === old.id)?.moment).toBe('esteira');
    const day = await tutorDay(mel.email, mel.id);
    expect(day.posts.some((p) => p.id === old.id && p.moment === 'esteira')).toBe(true);
  }, SLOW);

  it('áudio desligado: o post novo com áudio é recusado e o que já tem áudio continua', async () => {
    const old = (await post(attendant, [mel.id], { audio: true }).expect(201)).body as DiaryPost;
    await apply(owner, { audioRecord: false });
    const res = await post(attendant, [mel.id], { audio: true }).expect(400);
    expect(res.body.code).toBe('DIARY_OPTION_OFF');
    await post(attendant, [mel.id]).expect(201);
    const list = (await ctx.http().get('/v1/diary').set(...bearer(attendant)).expect(200)).body as DiaryPost[];
    expect(list.find((p) => p.id === old.id)?.media.some((m) => m.kind === 'audio')).toBe(true);
  }, SLOW);

  it('"Tutor ouve o áudio" desligado: o áudio novo chega ao tutor só como texto e o antigo segue ouvível', async () => {
    const old = (await post(attendant, [mel.id], { audio: true }).expect(201)).body as DiaryPost;
    await apply(owner, { audioTutorListens: false });
    const novo = (await post(attendant, [mel.id], { audio: true }).expect(201)).body as DiaryPost;
    const day = await tutorDay(mel.email, mel.id);
    const oldAudio = day.posts.find((p) => p.id === old.id)!.media.find((m) => m.kind === 'audio')!;
    const newAudio = day.posts.find((p) => p.id === novo.id)!.media.find((m) => m.kind === 'audio')!;
    expect(oldAudio.url).not.toBe('');
    expect(oldAudio.playable).toBeUndefined();
    expect(newAudio.url).toBe('');
    expect(newAudio.playable).toBe(false);
    // A equipe continua ouvindo.
    const list = (await ctx.http().get('/v1/diary').set(...bearer(attendant)).expect(200)).body as DiaryPost[];
    expect(list.find((p) => p.id === novo.id)!.media.find((m) => m.kind === 'audio')!.url).not.toBe('');
    // Religar depois não muda o áudio que já foi gravado.
    await apply(owner, { audioTutorListens: true });
    const later = await tutorDay(mel.email, mel.id);
    expect(later.posts.find((p) => p.id === novo.id)!.media.find((m) => m.kind === 'audio')!.playable).toBe(false);
  }, SLOW);

  it('"Transcrever sozinho" desligado: o áudio fica salvo e o serviço recebe 0 chamadas', async () => {
    await ctx.http().put('/v1/diary/transcription').set(...bearer(owner)).send({ enabled: true, acceptNotice: true }).expect(200);
    await apply(owner, { audioTranscribe: false });
    const res = (await post(attendant, [mel.id], { audio: true }).expect(201)).body as DiaryPost;
    await ctx.app.get(DiaryService).idle();
    expect(res.media.find((m) => m.kind === 'audio')!.transcriptState).toBe('nenhuma');
    expect(ctx.transcriber.calls).toBe(0);
  }, SLOW);

  it('banho desligado: a foto nova do banho é recusada', async () => {
    const appt = (
      await ctx
        .http()
        .post('/v1/appointments')
        .set(...bearer(owner))
        .send({ clientId: (await ctx.prisma.pet.findUniqueOrThrow({ where: { id: mel.id } })).clientId, petId: mel.id, serviceId, startsAt: '2026-11-11T09:00:00-03:00' })
        .expect(201)
    ).body as { id: string };
    await ctx.http().post(`/v1/appointments/${appt.id}/status`).set(...bearer(owner)).send({ status: 'em_atendimento' }).expect(201);
    await apply(owner, { momentBanho: false });
    const res = await ctx
      .http()
      .post(`/v1/appointments/${appt.id}/photo`)
      .set(...bearer(owner))
      .attach('file', jpeg(), { filename: 'foto', contentType: 'image/jpeg' })
      .expect(409);
    expect(res.body.code).toBe('DIARY_OPTION_OFF');
  }, SLOW);
});

describe('resumo do dia por pet (tela 04)', () => {
  it('o total de momentos de cada pet é igual ao que foi gravado para ele no dia (diferença 0)', async () => {
    const clientId = (await ctx.prisma.pet.findUniqueOrThrow({ where: { id: mel.id } })).clientId;
    const day = new Date(NOW);
    const startsAt = new Date(day.getTime() - 3_600_000);
    const endsAt = new Date(day.getTime() + 3_600_000);
    const creche = await ctx.prisma.appointment.create({
      data: { shopId: owner.shop.id, clientId, petId: mel.id, serviceId: crecheId, startsAt, endsAt, price: 8000, arrivedAt: startsAt },
    });
    await ctx.prisma.appointment.create({
      data: { shopId: owner.shop.id, clientId, petId: mel.id, serviceId, startsAt, endsAt, price: 5000, startedAt: day, status: 'em_atendimento' },
    });
    const thorClient = (await ctx.prisma.pet.findUniqueOrThrow({ where: { id: thor.id } })).clientId;
    await ctx.prisma.appointment.create({
      data: { shopId: owner.shop.id, clientId: thorClient, petId: thor.id, serviceId: crecheId, startsAt, endsAt, price: 8000 },
    });
    await post(attendant, [mel.id], { moment: 'passeio' }).expect(201);
    await post(attendant, [mel.id, thor.id], { moment: 'almoco', audio: true }).expect(201);
    await post(attendant, [mel.id]).expect(201);
    expect(creche.arrivedAt).not.toBeNull();

    const s = await summary(owner);
    const m = s.pets.find((p) => p.petId === mel.id)!;
    const t = s.pets.find((p) => p.petId === thor.id)!;
    const posts = await ctx.prisma.diaryPostPet.count({ where: { petId: mel.id, post: { deletedAt: null, day: s.day } } });
    const arrivals = await ctx.prisma.appointment.count({ where: { petId: mel.id, arrivedAt: { not: null } } });
    const baths = await ctx.prisma.appointment.count({ where: { petId: mel.id, startedAt: { not: null }, serviceId } });
    expect(posts).toBe(3);
    expect(m.records - (posts + arrivals + baths)).toBe(0);
    expect(m.records).toBe(5);
    expect(m.breakdown).toEqual({ arrival: 1, posts: 3, bath: 1 });
    expect(m.momentsDone).toBe(3); // passeio, almoço e banho
    expect(m.momentsTotal).toBe(5);
    expect(m.hasReport).toBe(true);
    expect(m.hasAudio).toBe(true);
    expect(t.records).toBe(1);
    expect(t.breakdown).toEqual({ arrival: 0, posts: 1, bath: 0 });
    expect(s.totals.pets).toBe(2);
    expect(s.totals.withReport + s.totals.withoutReport).toBe(s.totals.pets);

    // Apagar um post muda o total na hora: nada é contado por fora.
    const list = (await ctx.http().get('/v1/diary').set(...bearer(owner)).expect(200)).body as DiaryPost[];
    await ctx.http().delete(`/v1/diary/${list[0]!.id}`).set(...bearer(owner)).expect(204);
    const after = (await summary(owner)).pets.find((p) => p.petId === mel.id)!;
    expect(after.records).toBe(4);
  }, SLOW);

  it('desligar um momento não apaga o que já foi gravado no resumo; o "de N" encolhe', async () => {
    await post(attendant, [mel.id], { moment: 'esteira' }).expect(201);
    await apply(owner, { momentEsteira: false });
    const m = (await summary(owner)).pets.find((p) => p.petId === mel.id)!;
    expect(m.records).toBe(1);
    expect(m.momentsTotal).toBe(4);
    expect(m.lastMoment).toBe('esteira');
  }, SLOW);

  it('hospedagem de 3 dias: no 2º dia a chegada do 1º não conta, e o total é só o que foi gravado no dia', async () => {
    const clientId = (await ctx.prisma.pet.findUniqueOrThrow({ where: { id: mel.id } })).clientId;
    const day = new Date(NOW).getTime();
    const startsAt = new Date(day - 86_400_000);
    const endsAt = new Date(day + 86_400_000);
    await ctx.prisma.appointment.create({
      data: { shopId: owner.shop.id, clientId, petId: mel.id, serviceId: crecheId, startsAt, endsAt, price: 8000, arrivedAt: startsAt },
    });
    // Banho que começou ontem e ainda cruza hoje.
    await ctx.prisma.appointment.create({
      data: { shopId: owner.shop.id, clientId, petId: mel.id, serviceId, startsAt, endsAt, price: 5000, startedAt: startsAt, status: 'em_atendimento' },
    });

    const vazio = (await summary(owner)).pets.find((p) => p.petId === mel.id)!;
    // O pet continua na lista, mas sem registro que não existe no dia.
    expect(vazio.breakdown).toEqual({ arrival: 0, posts: 0, bath: 0 });
    expect(vazio.records).toBe(0);
    expect(vazio.lastRecordAt).toBeNull();
    expect(vazio.lastRecordKind).toBeNull();

    await post(attendant, [mel.id], { moment: 'passeio' }).expect(201);
    const s = await summary(owner);
    const m = s.pets.find((p) => p.petId === mel.id)!;
    const posts = await ctx.prisma.diaryPostPet.count({ where: { petId: mel.id, post: { deletedAt: null, day: s.day } } });
    expect(m.records - posts).toBe(0);
    expect(m.breakdown).toEqual({ arrival: 0, posts: 1, bath: 0 });
    expect(m.lastRecordKind).toBe('foto');
  }, SLOW);

  it('é só da creche: a outra loja não enxerga estes pets, e dia sem nada volta lista vazia', async () => {
    await post(attendant, [mel.id]).expect(201);
    const other = await summary(otherOwner);
    expect(other.pets).toEqual([]);
    const vazio = (await ctx.http().get('/v1/diary/summary?day=2020-01-01').set(...bearer(owner)).expect(200)).body as DiarySummary;
    expect(vazio.pets).toEqual([]);
    await ctx.http().get('/v1/diary/summary?day=ontem').set(...bearer(owner)).expect(400);
    await ctx.http().get('/v1/diary/summary').expect(401);
  }, SLOW);
});

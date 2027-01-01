import { describe, expect, it } from 'vitest';

import {
  checkAudioLimit,
  checkDiaryLimits,
  DIARY_DEFAULT_LIMITS,
  DIARY_MOMENT_LABELS,
  DIARY_MOMENTS,
  diaryKindOf,
  diaryMomentSchema,
  diaryPostInputSchema,
  formatBytes,
  transcriptEditInputSchema,
  transcriptionSettingInputSchema,
  tutorDayQuerySchema,
  tutorPetDaySchema,
} from './index.js';

const uuid = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';

const dayPost = (moment: unknown) => ({
  id: uuid,
  day: '2026-11-10',
  caption: 'Comeu tudo',
  createdAt: '2026-11-10T15:00:00.000Z',
  origin: 'manual',
  pets: [{ id: uuid, name: 'Mel' }],
  media: [{ id: uuid, kind: 'foto', url: 'https://m.test/a.jpg', contentType: 'image/jpeg', sizeBytes: 10, transcript: null, transcriptState: 'nenhuma' }],
  moment,
});
const dayOf = (posts: unknown[], status: unknown = { arrivedAt: null, readyAt: null, departedAt: null }) => ({
  petId: uuid,
  day: '2026-11-10',
  status,
  posts,
});

describe('resposta do dia aberto (PET-232)', () => {
  it('aceita post com momento, post sem momento (null) e dia sem post', () => {
    expect(tutorPetDaySchema.safeParse(dayOf([dayPost('almoco')])).success).toBe(true);
    expect(tutorPetDaySchema.safeParse(dayOf([dayPost(null)])).success).toBe(true);
    expect(tutorPetDaySchema.safeParse(dayOf([])).success).toBe(true);
  });

  it('recusa momento fora dos quatro, inclusive com acento ou maiúscula', () => {
    expect(tutorPetDaySchema.safeParse(dayOf([dayPost('banho')])).success).toBe(false);
    expect(tutorPetDaySchema.safeParse(dayOf([dayPost('Almoço')])).success).toBe(false);
    expect(tutorPetDaySchema.safeParse(dayOf([dayPost(undefined)])).success).toBe(false);
  });

  it('a faixa de estado exige as três etapas, com horário ISO ou null', () => {
    const iso = '2026-11-10T11:30:00.000Z';
    expect(tutorPetDaySchema.safeParse(dayOf([], { arrivedAt: iso, readyAt: iso, departedAt: iso })).success).toBe(true);
    expect(tutorPetDaySchema.safeParse(dayOf([], { arrivedAt: iso, readyAt: null })).success).toBe(false);
    expect(tutorPetDaySchema.safeParse(dayOf([], { arrivedAt: 'ontem', readyAt: null, departedAt: null })).success).toBe(false);
  });
});

describe('dia aberto do pet (PET-232)', () => {
  it('o momento aceita só passeio, esteira, almoço e descanso', () => {
    expect([...DIARY_MOMENTS]).toEqual(['passeio', 'esteira', 'almoco', 'descanso']);
    expect(diaryMomentSchema.safeParse('almoco').success).toBe(true);
    expect(diaryMomentSchema.safeParse('banho').success).toBe(false);
    expect(DIARY_MOMENT_LABELS.almoco).toBe('Almoço');
  });

  it('a consulta exige o pet e aceita o dia opcional no formato AAAA-MM-DD', () => {
    expect(tutorDayQuerySchema.safeParse({ petId: uuid }).success).toBe(true);
    expect(tutorDayQuerySchema.safeParse({ petId: uuid, day: '2026-11-10' }).success).toBe(true);
    expect(tutorDayQuerySchema.safeParse({}).success).toBe(false);
    expect(tutorDayQuerySchema.safeParse({ petId: uuid, day: '10/11/2026' }).success).toBe(false);
    expect(tutorDayQuerySchema.safeParse({ petId: uuid, day: '2026-13-45' }).success).toBe(false);
  });
});

describe('diário de fotos e vídeos', () => {
  it('os limites padrão são 10 MB por foto, 100 MB por vídeo e 5 mídias', () => {
    expect(DIARY_DEFAULT_LIMITS).toEqual({
      maxPhotoBytes: 10 * 1024 * 1024,
      maxVideoBytes: 100 * 1024 * 1024,
      maxPerPost: 5,
    });
  });

  it('escreve o limite em MB', () => {
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1,5 MB');
  });

  it('separa foto de vídeo pelo tipo', () => {
    expect(diaryKindOf('image/jpeg')).toBe('foto');
    expect(diaryKindOf('video/mp4')).toBe('video');
    expect(diaryKindOf('image/svg+xml')).toBeNull();
    expect(diaryKindOf('application/pdf')).toBeNull();
  });

  it('o post precisa de pelo menos um pet', () => {
    expect(diaryPostInputSchema.safeParse({ petIds: [] }).success).toBe(false);
    const ok = diaryPostInputSchema.parse({ petIds: [uuid], caption: '  Dia de sol ' });
    expect(ok.caption).toBe('Dia de sol');
    expect(diaryPostInputSchema.parse({ petIds: [uuid] }).caption).toBe('');
    expect(diaryPostInputSchema.safeParse({ petIds: ['x'] }).success).toBe(false);
  });

  it('PET-233: momento é opcional, vira null quando falta e só aceita os quatro valores', () => {
    const base = { petIds: [uuid], caption: '' };
    expect(diaryPostInputSchema.parse(base).moment).toBeNull();
    expect(diaryPostInputSchema.parse({ ...base, moment: null }).moment).toBeNull();
    expect(diaryPostInputSchema.parse({ ...base, moment: 'descanso' }).moment).toBe('descanso');
    expect(diaryPostInputSchema.safeParse({ ...base, moment: 'banho' }).success).toBe(false);
  });
});

describe('áudio e transcrição (PET-234)', () => {
  it('ligar exige confirmar o aviso; desligar não', () => {
    expect(transcriptionSettingInputSchema.safeParse({ enabled: true }).success).toBe(false);
    expect(transcriptionSettingInputSchema.safeParse({ enabled: true, acceptNotice: false }).success).toBe(false);
    expect(transcriptionSettingInputSchema.safeParse({ enabled: true, acceptNotice: true }).success).toBe(true);
    expect(transcriptionSettingInputSchema.safeParse({ enabled: false }).success).toBe(true);
  });

  it('o texto corrigido não pode ficar vazio', () => {
    expect(transcriptEditInputSchema.safeParse({ transcript: '   ' }).success).toBe(false);
    expect(transcriptEditInputSchema.parse({ transcript: ' Oi ' }).transcript).toBe('Oi');
  });

  it('o áudio segue o limite de foto da creche e sozinho já vale como post', () => {
    expect(checkAudioLimit(1000, { ...DIARY_DEFAULT_LIMITS, maxPhotoBytes: 500 })).toMatch(/áudio/);
    expect(checkAudioLimit(500, { ...DIARY_DEFAULT_LIMITS, maxPhotoBytes: 500 })).toBeNull();
    expect(checkDiaryLimits([], DIARY_DEFAULT_LIMITS, true)).toBeNull();
    expect(checkDiaryLimits([], DIARY_DEFAULT_LIMITS)).not.toBeNull();
  });
});

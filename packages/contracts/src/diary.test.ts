import { describe, expect, it } from 'vitest';

import { DIARY_DEFAULT_LIMITS, diaryKindOf, diaryPostInputSchema, formatBytes } from './index.js';

const uuid = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';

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
});

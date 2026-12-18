import { checkDiaryLimits as checkLimits } from '@petsystem/contracts';
import { describe, expect, it } from 'vitest';

import { parsePetIds } from './diary.controller.js';
import { limitsOf, sniffContentType } from './diary.rules.js';

const MB = 1024 * 1024;
const limits = { maxPhotoBytes: 10 * MB, maxVideoBytes: 100 * MB, maxPerPost: 5 };

describe('sniffContentType', () => {
  it('reconhece foto e vídeo pelos primeiros bytes', () => {
    expect(sniffContentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('image/jpeg');
    expect(sniffContentType(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]))).toBe('image/png');
    expect(sniffContentType(Buffer.from('GIF89a......'))).toBe('image/gif');
    expect(sniffContentType(Buffer.from('RIFF....WEBPVP8 '))).toBe('image/webp');
    expect(sniffContentType(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0]))).toBe('video/webm');
    expect(sniffContentType(Buffer.from('\0\0\0\x18ftypmp42'))).toBe('video/mp4');
    expect(sniffContentType(Buffer.from('\0\0\0\x14ftypqt  '))).toBe('video/quicktime');
  });
  it('recusa o que não é mídia aceita (texto, SVG, executável, vazio)', () => {
    expect(sniffContentType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffContentType(Buffer.from('MZ\x90\0\x03\0\0\0'))).toBeNull();
    expect(sniffContentType(Buffer.from('texto qualquer'))).toBeNull();
    expect(sniffContentType(Buffer.alloc(0))).toBeNull();
  });
});

describe('limitsOf', () => {
  it('sem configuração da loja valem 10 MB, 100 MB e 5 mídias', () => {
    expect(limitsOf(null)).toEqual(limits);
  });
  it('com configuração, vale a da loja', () => {
    const row = { maxPhotoBytes: 1, maxVideoBytes: 150 * MB, maxPerPost: 8 };
    expect(limitsOf(row)).toEqual(row);
  });
});

describe('checkLimits', () => {
  const photo = (size: number) => ({ size, contentType: 'image/jpeg' });
  const video = (size: number) => ({ size, contentType: 'video/mp4' });

  it('aceita 10 MB por foto e 5 mídias, com 4 fotos e 1 vídeo', () => {
    expect(checkLimits([photo(10 * MB), photo(1), photo(1), photo(1), video(30 * MB)], limits)).toBeNull();
  });
  it('recusa foto de 11 MB dizendo o limite', () => {
    expect(checkLimits([photo(11 * MB)], limits)).toBe('Cada foto pode ter no máximo 10 MB');
  });
  it('recusa a 6ª mídia dizendo o limite', () => {
    expect(checkLimits(Array.from({ length: 6 }, () => photo(1)), limits)).toBe(
      'Cada post pode ter no máximo 5 mídias',
    );
  });
  it('vídeo vai até 100 MB e a creche com 150 MB aceita o que a outra recusa', () => {
    expect(checkLimits([video(100 * MB)], limits)).toBeNull();
    expect(checkLimits([video(101 * MB)], limits)).toBe('Cada vídeo pode ter no máximo 100 MB');
    expect(checkLimits([video(101 * MB)], { ...limits, maxVideoBytes: 150 * MB })).toBeNull();
  });
  it('recusa envio vazio e tipo que não é mídia', () => {
    expect(checkLimits([], limits)).toMatch(/pelo menos uma/);
    expect(checkLimits([{ size: 1, contentType: 'application/pdf' }], limits)).toMatch(/Só fotos/);
  });
});

describe('parsePetIds', () => {
  const id = '0b6f1f3e-6a8e-4d3c-9f55-2b1f8e0c9a11';
  it('aceita lista JSON, campo repetido e valor único', () => {
    expect(parsePetIds(`["${id}"]`)).toEqual([id]);
    expect(parsePetIds([id, id])).toEqual([id, id]);
    expect(parsePetIds(id)).toEqual([id]);
    expect(parsePetIds(`${id}, ${id}`)).toEqual([id, id]);
  });
  it('sem o campo, devolve lista vazia', () => {
    expect(parsePetIds(undefined)).toEqual([]);
  });
});

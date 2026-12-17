import { createHash } from 'node:crypto';

import sharp from 'sharp';

import { MARKETING_PHOTO_SIDE, MARKETING_PHOTO_TYPES } from './marketing-art.js';

/** Foto recusada (tamanho, formato ou arquivo ilegível). Vira erro 400 na rota. */
export class MarketingPhotoError extends Error {}

export type MarketingPhoto = { data: Buffer; hash: string };

/** Formatos aceitos pelo conteúdo do arquivo, não só pelo tipo que o navegador informou. */
const FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_BYTES = 30 * 1024 * 1024;

/**
 * Compacta a foto do post para WebP de qualidade 85, lado maior limitado a 1600px, sem cortar nem
 * ampliar. O hash vem do conteúdo final (mesma foto, mesma chave no bucket).
 */
export async function processMarketingPhoto(
  input: Buffer,
  mimetype: string,
): Promise<MarketingPhoto> {
  if (input.length === 0) throw new MarketingPhotoError('Envie uma foto');
  if (input.length > MAX_BYTES) {
    throw new MarketingPhotoError('A foto pode ter no máximo 30 MB');
  }
  if (!MARKETING_PHOTO_TYPES.includes(mimetype as (typeof MARKETING_PHOTO_TYPES)[number])) {
    throw new MarketingPhotoError('Envie a foto em JPG, PNG ou WebP');
  }

  let format: string | undefined;
  try {
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new MarketingPhotoError('Não foi possível ler a foto');
  }
  if (!format || !FORMATS.has(format)) {
    throw new MarketingPhotoError('Envie a foto em JPG, PNG ou WebP');
  }

  try {
    const data = await sharp(input)
      .rotate() // respeita a orientação da foto do celular (EXIF)
      .resize({
        width: MARKETING_PHOTO_SIDE,
        height: MARKETING_PHOTO_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer();
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    return { data, hash };
  } catch {
    throw new MarketingPhotoError('Não foi possível ler a foto');
  }
}
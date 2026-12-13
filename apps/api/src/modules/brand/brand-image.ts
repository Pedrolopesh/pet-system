import { createHash } from 'node:crypto';

import {
  BRAND_IMAGE_MAX_SIDE,
  BRAND_IMAGE_TYPES,
  BRAND_MAX_UPLOAD_BYTES,
  BRAND_WEBP_QUALITY,
  type BrandImageKind,
} from '@petsystem/contracts';
import sharp from 'sharp';

/** Imagem recusada (tamanho, formato ou arquivo ilegível). Vira erro 400 na rota. */
export class BrandImageError extends Error {}

export type BrandImage = { data: Buffer; hash: string; width: number; height: number };

/** Formatos aceitos pelo conteúdo do arquivo, não só pelo tipo que o navegador informou. */
const FORMATS = new Set(['jpeg', 'png', 'webp']);

/**
 * Compacta a imagem da marca para WebP de qualidade 85, com o lado maior limitado
 * (logo 512px, capa 1600px), sem cortar nem ampliar. O hash vem do conteúdo final.
 */
export async function processBrandImage(
  input: Buffer,
  mimetype: string,
  kind: BrandImageKind,
): Promise<BrandImage> {
  if (input.length === 0) throw new BrandImageError('Envie uma imagem');
  if (input.length > BRAND_MAX_UPLOAD_BYTES) {
    throw new BrandImageError('A imagem pode ter no máximo 30 MB');
  }
  if (!(BRAND_IMAGE_TYPES as readonly string[]).includes(mimetype)) {
    throw new BrandImageError('Envie a imagem em JPG, PNG ou WebP');
  }

  let format: string | undefined;
  try {
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new BrandImageError('Não foi possível ler a imagem');
  }
  if (!format || !FORMATS.has(format)) {
    throw new BrandImageError('Envie a imagem em JPG, PNG ou WebP');
  }

  const max = BRAND_IMAGE_MAX_SIDE[kind];
  try {
    const { data, info } = await sharp(input)
      .rotate() // respeita a orientação da foto do celular (EXIF)
      .resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: BRAND_WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    return { data, hash, width: info.width, height: info.height };
  } catch {
    throw new BrandImageError('Não foi possível ler a imagem');
  }
}

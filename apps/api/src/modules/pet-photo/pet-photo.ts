import { PET_PHOTO_MAX_BYTES, PET_PHOTO_MAX_SIDE } from '@petsystem/contracts';
import sharp from 'sharp';

/** Foto recusada (tamanho, formato ou arquivo ilegível). Vira erro 400 INVALID_MEDIA na rota. */
export class PetPhotoError extends Error {}

export type PetPhotoFormat = 'jpeg' | 'png' | 'webp';
export type PetPhoto = {
  data: Buffer;
  /** Extensão da chave: jpg, png ou webp. */
  ext: 'jpg' | 'png' | 'webp';
  contentType: string;
};

const FORMATS: Record<PetPhotoFormat, Pick<PetPhoto, 'ext' | 'contentType'>> = {
  jpeg: { ext: 'jpg', contentType: 'image/jpeg' },
  png: { ext: 'png', contentType: 'image/png' },
  webp: { ext: 'webp', contentType: 'image/webp' },
};

const unreadable = (): PetPhotoError => new PetPhotoError('Não foi possível ler a foto');

/**
 * Confere o tipo pelo CONTEÚDO do arquivo (o content-type que o app informa não vale) e reduz a
 * foto para no máximo 800 px no lado maior, sem cortar nem ampliar, mantendo o formato.
 */
export async function processPetPhoto(input: Buffer): Promise<PetPhoto> {
  if (input.length === 0) throw new PetPhotoError('Envie uma foto');
  if (input.length > PET_PHOTO_MAX_BYTES) throw new PetPhotoError('A foto pode ter no máximo 5 MB');

  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: 80_000_000 }).metadata()).format;
  } catch {
    throw unreadable();
  }
  if (format !== 'jpeg' && format !== 'png' && format !== 'webp') {
    throw new PetPhotoError('Envie a foto em JPEG, PNG ou WebP');
  }

  try {
    let image = sharp(input, { limitInputPixels: 80_000_000 })
      .rotate() // respeita a orientação da foto do celular (EXIF)
      .resize({
        width: PET_PHOTO_MAX_SIDE,
        height: PET_PHOTO_MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      });
    image =
      format === 'jpeg'
        ? image.jpeg({ quality: 85 })
        : format === 'png'
          ? image.png()
          : image.webp({ quality: 85 });
    return { data: await image.toBuffer(), ...FORMATS[format] };
  } catch {
    throw unreadable();
  }
}

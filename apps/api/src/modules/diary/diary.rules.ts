import { DIARY_DEFAULT_LIMITS, type DiaryLimits } from '@petsystem/contracts';

/** Tipo real do arquivo pelos primeiros bytes (o content-type enviado pelo app não é confiável). */
export function sniffContentType(head: Buffer): string | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
    return 'image/jpeg';
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png';
  if (head.length >= 6 && ['GIF87a', 'GIF89a'].includes(head.subarray(0, 6).toString('latin1')))
    return 'image/gif';
  if (
    head.length >= 12 &&
    head.subarray(0, 4).toString('latin1') === 'RIFF' &&
    head.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp';
  if (head.length >= 4 && head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])))
    return 'video/webm';
  if (head.length >= 12 && head.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = head.subarray(8, 12).toString('latin1');
    return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  return null;
}

export const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

/** Limites da loja: a linha de configuração, ou os padrões quando ela não existe. */
export const limitsOf = (
  row: { maxPhotoBytes: number; maxVideoBytes: number; maxPerPost: number } | null,
): DiaryLimits =>
  row
    ? {
        maxPhotoBytes: row.maxPhotoBytes,
        maxVideoBytes: row.maxVideoBytes,
        maxPerPost: row.maxPerPost,
      }
    : { ...DIARY_DEFAULT_LIMITS };

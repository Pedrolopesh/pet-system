import {
  brandTones,
  contrastWithWhite,
  DEFAULT_MARKETING_CONSENT,
  MARKETING_PHOTO_MAX_SIDE,
  MIN_BRAND_CONTRAST,
  POST_ART_SIZE,
} from '@petsystem/contracts';
import sharp from 'sharp';

/**
 * A arte do post (PET-16), gerada no servidor: um SVG de {POST_ART_SIZE}×{POST_ART_SIZE} montado
 * a partir do modelo do post e da marca da creche (PET-2), depois convertido para PNG.
 *
 * Com a marca da creche, a arte usa o logo e a cor dela. Sem marca, sai em layout neutro com o
 * nome da creche — nunca com o logo do Pet System no lugar da creche. O texto sobre a cor segue
 * a regra de contraste do PET-24: a cor só entra na arte se passar no contraste com branco;
 * senão a arte fica neutra.
 */

/** Cor neutra da arte quando a loja não tem marca legível. Fica fora das 10 cores prontas. */
export const NEUTRAL_ART_COLOR = '#334155';

export type MarketingArtBrand = {
  /** Nome da creche (sempre aparece na arte). */
  shopName: string;
  /** URL do logo da creche (null sem marca). */
  logoUrl: string | null;
  /** Cor principal da creche (null sem marca). */
  brandColor: string | null;
};

export type MarketingArtInput = {
  headline: string;
  text: string;
  /** URL pública da foto do post (null sem foto). */
  photoUrl: string | null;
  brand: MarketingArtBrand;
};

export type MarketingArt = {
  svg: string;
  png: Buffer;
  layout: 'creche' | 'neutra';
  color: string;
  /** Contraste do texto branco com a cor da arte. */
  contrast: number;
};

/** A cor que entra na arte: a da creche se ela passa no contraste; senão, a neutra. */
export const artColor = (brandColor: string | null | undefined): string =>
  brandColor && contrastWithWhite(brandColor) >= MIN_BRAND_CONTRAST ? brandColor : NEUTRAL_ART_COLOR;

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/** Quebra em linhas de até `max` caracteres, por palavras; cada linha vira um `<tspan>`. */
const wrapLines = (value: string, max: number): string[] => {
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > max && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
};

const tspans = (value: string, max: number, x: number, dy: number): string =>
  wrapLines(value, max)
    .map((l, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : dy}">${escapeXml(l)}</tspan>`)
    .join('');

/** O SVG da arte. Só sai daqui: é a única fonte da imagem do post. */
export function marketingArtSvg(input: MarketingArtInput): string {
  const { shopName, logoUrl, brandColor } = input.brand;
  const color = artColor(brandColor);
  const tones = brandTones(color);
  const S = POST_ART_SIZE;
  const photo = input.photoUrl
    ? `<image href="${escapeXml(input.photoUrl)}" x="0" y="0" width="${S}" height="${S}" preserveAspectRatio="xMidYMid slice"/>`
    : '';
  // Com foto, uma faixa escura atrás do texto para o branco ficar legível em qualquer foto.
  const overlay = input.photoUrl
    ? `<rect x="0" y="${S - 400}" width="${S}" height="400" fill="#111827" opacity="0.72"/>`
    : '';
  const logo = logoUrl
    ? `<image href="${escapeXml(logoUrl)}" x="72" y="72" width="150" height="150" preserveAspectRatio="xMidYMid meet"/>`
    : '';
  // Sem marca, a arte leva só o nome da creche: nunca o logo do Pet System no lugar da creche.
  const label = escapeXml(shopName);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">`,
    `<rect width="${S}" height="${S}" fill="${tones.mist}"/>`,
    photo,
    overlay,
    logo,
    `<text x="${logoUrl ? 250 : 72}" y="150" font-family="sans-serif" font-size="44" font-weight="700" fill="${tones.ink}">${label}</text>`,
    `<rect x="72" y="${S - 330}" width="${S - 144}" height="8" fill="${tones.brand}"/>`,
    `<text x="72" y="${S - 240}" font-family="sans-serif" font-size="72" font-weight="800" fill="#ffffff">`,
    tspans(input.headline || shopName, 16, 72, 84),
    `</text>`,
    input.text
      ? `<text x="72" y="${S - 110}" font-family="sans-serif" font-size="36" fill="#ffffff">${tspans(input.text, 40, 72, 46)}</text>`
      : '',
    `</svg>`,
  ]
    .filter(Boolean)
    .join('');
}

/** A arte pronta: SVG, PNG quadrado e qual layout/cor foram usados. */
export async function renderMarketingArt(input: MarketingArtInput): Promise<MarketingArt> {
  const svg = marketingArtSvg(input);
  const png = await sharp(Buffer.from(svg))
    .resize(POST_ART_SIZE, POST_ART_SIZE)
    .png()
    .toBuffer();
  const color = artColor(input.brand.brandColor);
  return {
    svg,
    png,
    layout: input.brand.logoUrl ? 'creche' : 'neutra',
    color,
    contrast: contrastWithWhite(color),
  };
}

/** O lembrete de consentimento que a montagem mostra (editável pela creche). */
export const consentReminder = (note: string | null | undefined): string =>
  note?.trim() || DEFAULT_MARKETING_CONSENT;

/** Formatos aceitos na foto do post (mesmos da marca: JPG, PNG e WebP). */
export const MARKETING_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Lado maior da foto do post depois de compactada. */
export const MARKETING_PHOTO_SIDE = MARKETING_PHOTO_MAX_SIDE;
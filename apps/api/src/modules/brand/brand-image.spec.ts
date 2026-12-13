import { randomBytes } from 'node:crypto';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { BrandImageError, processBrandImage } from './brand-image.js';

const MB = 1024 * 1024;

/** Foto de ruído: não comprime, então dá para chegar perto do tamanho de uma foto de celular. */
const noise = (width: number, height: number) =>
  sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } });

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#ba2bd2' } });

const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
);

describe('processBrandImage', () => {
  it('JPG de 25 MB vira WebP com no máximo 512px no lado maior (logo)', async () => {
    const jpg = await noise(3400, 3000)
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer();
    expect(jpg.length).toBeGreaterThanOrEqual(25 * MB);
    expect(jpg.length).toBeLessThanOrEqual(30 * MB);

    const out = await processBrandImage(jpg, 'image/jpeg', 'logo');
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe('webp');
    expect(Math.max(meta.width, meta.height)).toBe(512);
    expect(out.data.length).toBeLessThan(jpg.length);
  }, 60_000);

  it('capa fica com no máximo 1600px e mantém a proporção (não corta)', async () => {
    const png = await solid(4000, 1000).png().toBuffer();
    const out = await processBrandImage(png, 'image/png', 'capa');
    expect([out.width, out.height]).toEqual([1600, 400]);
    expect((await sharp(out.data).metadata()).format).toBe('webp');
  });

  it('não amplia imagem pequena', async () => {
    const webp = await solid(300, 120).webp().toBuffer();
    const out = await processBrandImage(webp, 'image/webp', 'logo');
    expect([out.width, out.height]).toEqual([300, 120]);
  });

  it('o hash vem do conteúdo: mesma imagem, mesmo hash; outra imagem, outro hash', async () => {
    const a = await solid(200, 200).png().toBuffer();
    const b = await sharp({
      create: { width: 200, height: 200, channels: 3, background: '#047857' },
    })
      .png()
      .toBuffer();
    const [ha, ha2, hb] = await Promise.all([
      processBrandImage(a, 'image/png', 'logo'),
      processBrandImage(a, 'image/png', 'logo'),
      processBrandImage(b, 'image/png', 'logo'),
    ]);
    expect(ha.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(ha.hash).toBe(ha2.hash);
    expect(hb.hash).not.toBe(ha.hash);
  });

  it('recusa arquivo maior que 30 MB', async () => {
    const big = Buffer.alloc(31 * MB);
    await expect(processBrandImage(big, 'image/jpeg', 'logo')).rejects.toBeInstanceOf(
      BrandImageError,
    );
  });

  it('recusa SVG e GIF, mesmo com o tipo trocado', async () => {
    const gif = await solid(10, 10).gif().toBuffer();
    await expect(processBrandImage(SVG, 'image/svg+xml', 'logo')).rejects.toBeInstanceOf(
      BrandImageError,
    );
    await expect(processBrandImage(gif, 'image/gif', 'logo')).rejects.toBeInstanceOf(
      BrandImageError,
    );
    await expect(processBrandImage(SVG, 'image/png', 'logo')).rejects.toBeInstanceOf(
      BrandImageError,
    );
    await expect(processBrandImage(gif, 'image/jpeg', 'capa')).rejects.toBeInstanceOf(
      BrandImageError,
    );
  });

  it('recusa arquivo que não é imagem', async () => {
    await expect(
      processBrandImage(Buffer.from('não é imagem'), 'image/jpeg', 'logo'),
    ).rejects.toBeInstanceOf(BrandImageError);
    await expect(processBrandImage(Buffer.alloc(0), 'image/jpeg', 'logo')).rejects.toBeInstanceOf(
      BrandImageError,
    );
  });
});

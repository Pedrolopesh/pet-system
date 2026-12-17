import { DEFAULT_MARKETING_CONSENT, MIN_BRAND_CONTRAST } from '@petsystem/contracts';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { artColor, marketingArtSvg, NEUTRAL_ART_COLOR, renderMarketingArt } from './marketing-art.js';

const BRAND = {
  shopName: 'Creche CTD',
  logoUrl: 'https://imagens.exemplo.com/shops/x/brand/logo-0000000000000000.webp',
  brandColor: '#047857',
};
const NO_BRAND = { shopName: 'Creche CTD', logoUrl: null, brandColor: null };

describe('marketingArtSvg', () => {
  it('com a marca da creche, a arte leva o logo e a cor da creche', () => {
    const svg = marketingArtSvg({ headline: 'Aviso', text: 'Fechado na sexta', photoUrl: null, brand: BRAND });
    expect(svg).toContain(BRAND.logoUrl); // o logo da creche, não o do Pet System
    expect(svg).toContain('#047857'); // a cor da creche
    expect(svg).toContain('Creche CTD');
    expect(svg).toContain('Aviso');
  });

  it('sem marca, a arte é neutra: nome da creche e zero ocorrências do logo do Pet System', () => {
    const svg = marketingArtSvg({ headline: 'Aviso', text: '', photoUrl: null, brand: NO_BRAND });
    expect(svg).toContain('Creche CTD');
    expect(svg).toContain(NEUTRAL_ART_COLOR);
    expect(svg.toLocaleLowerCase()).not.toContain('pet system');
    expect(svg).not.toContain('<image'); // nenhum logo no lugar da creche
  });

  it('a cor clara demais (contraste menor que o mínimo do PET-24) sai da arte', () => {
    const svg = marketingArtSvg({
      headline: 'Aviso',
      text: '',
      photoUrl: null,
      brand: { ...BRAND, brandColor: '#ffff00' },
    });
    expect(svg).not.toContain('#ffff00');
    expect(svg).toContain(NEUTRAL_ART_COLOR);
    expect(artColor('#ffff00')).toBe(NEUTRAL_ART_COLOR);
    expect(artColor('#047857')).toBe('#047857');
    expect(artColor(null)).toBe(NEUTRAL_ART_COLOR);
  });

  it('escapa o que a creche digita (nada quebra a arte)', () => {
    const svg = marketingArtSvg({
      headline: 'Aviso <b>&</b>',
      text: '"aspas" e apóstrofo',
      photoUrl: null,
      brand: BRAND,
    });
    expect(svg).toContain('&lt;b&gt;');
    expect(svg).not.toContain('<b>');
  });

  it('com foto, a arte monta a foto e a faixa escura por trás do texto', () => {
    const svg = marketingArtSvg({
      headline: 'Momento',
      text: '',
      photoUrl: 'https://imagens.exemplo.com/shops/x/marketing/post-1.webp',
      brand: BRAND,
    });
    expect(svg).toContain('post-1.webp');
    expect(svg).toContain('opacity="0.72"');
  });
});

describe('renderMarketingArt', () => {
  it('gera um PNG quadrado de 1080×1080', async () => {
    const art = await renderMarketingArt({ headline: 'Aviso', text: 'ok', photoUrl: null, brand: BRAND });
    const meta = await sharp(art.png).metadata();
    expect(meta.format).toBe('png');
    expect([meta.width, meta.height]).toEqual([1080, 1080]);
    expect(art.layout).toBe('creche');
    expect(art.contrast).toBeGreaterThanOrEqual(MIN_BRAND_CONTRAST);
  }, 60_000);

  it('sem marca, o layout é neutro', async () => {
    const art = await renderMarketingArt({ headline: 'Aviso', text: '', photoUrl: null, brand: NO_BRAND });
    expect(art.layout).toBe('neutra');
    expect(art.color).toBe(NEUTRAL_ART_COLOR);
  }, 60_000);

  it('o lembrete de consentimento tem o padrão e aceita o texto da creche', async () => {
    const { consentReminder } = await import('./marketing-art.js');
    expect(consentReminder(null)).toBe(DEFAULT_MARKETING_CONSENT);
    expect(consentReminder('  ')).toBe(DEFAULT_MARKETING_CONSENT);
    expect(consentReminder('Pergunte antes de fotografar.')).toBe('Pergunte antes de fotografar.');
  });
});
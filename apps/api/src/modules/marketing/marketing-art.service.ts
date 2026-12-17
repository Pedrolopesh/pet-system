import { createHash } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import { BrandStorage } from '../brand/brand-storage.js';
import { marketingFolder, type MarketingPostRow } from './marketing-post-row.js';
import { renderMarketingArt } from './marketing-art.js';

/**
 * A arte do post, gerada no servidor com a marca da creche (PET-2): a arte é sempre a versão
 * atual do post e da marca. Sem bucket configurado, a arte sai só em memória (a exportação
 * funciona; o post fica sem `artUrl`).
 */
@Injectable()
export class MarketingArtService {
  private readonly logger = new Logger('Marketing');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BrandStorage) private readonly storage: BrandStorage,
  ) {}

  /** A arte do post como PNG, gerada na hora. */
  async pngFor(row: MarketingPostRow, shopId: string): Promise<Buffer> {
    const shop = await this.prisma.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: { name: true, logoUrl: true, brandColor: true },
    });
    const art = await renderMarketingArt({
      headline: row.headline,
      text: row.text,
      photoUrl: row.photoUrl,
      brand: { shopName: shop.name, logoUrl: shop.logoUrl, brandColor: shop.brandColor },
    });
    return art.png;
  }

  /** Gera a arte, guarda no bucket (quando há bucket) e devolve a URL para o Postgres. */
  async renderAndStore(row: MarketingPostRow, shopId: string): Promise<{ png: Buffer; url: string | null }> {
    const shop = await this.prisma.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: { name: true, logoUrl: true, brandColor: true },
    });
    const art = await renderMarketingArt({
      headline: row.headline,
      text: row.text,
      photoUrl: row.photoUrl,
      brand: { shopName: shop.name, logoUrl: shop.logoUrl, brandColor: shop.brandColor },
    });
    if (!this.storage.ready) return { png: art.png, url: null };

    const key = `${marketingFolder(shopId)}art-${row.id}-${createHash('sha256')
      .update(art.png)
      .digest('hex')
      .slice(0, 16)}.png`;
    try {
      await this.storage.put(key, art.png, 'image/png');
    } catch (error) {
      this.logger.error(`Falha ao enviar arte do post ao bucket: ${errorName(error)}`);
      throw error;
    }
    return { png: art.png, url: this.storage.publicUrl(key) };
  }
}

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : 'desconhecido';
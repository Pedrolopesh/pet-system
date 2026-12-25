import { Inject, Injectable, Logger } from '@nestjs/common';
import { type BrandColorInput, type BrandImageKind, ERROR_CODES, type Shop } from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SHOP_SELECT, toShop } from '../account/shop-view.js';
import { BrandImageError, processBrandImage } from './brand-image.js';
import { BrandStorage } from './brand-storage.js';

/** Arquivo recebido no envio (só o que a rota usa do multer). */
export type UploadedImage = { buffer: Buffer; mimetype: string; size: number };

const FIELD = { logo: 'logoUrl', capa: 'coverUrl' } as const satisfies Record<
  BrandImageKind,
  'logoUrl' | 'coverUrl'
>;

export const invalidImage = (message: string): AppError =>
  new AppError(400, ERROR_CODES.INVALID_IMAGE, message);

const unavailable = (): AppError =>
  new AppError(
    503,
    ERROR_CODES.STORAGE_UNAVAILABLE,
    'Não foi possível guardar a imagem agora. Tente de novo em alguns minutos',
  );

const demoReadOnly = (): AppError =>
  new AppError(403, ERROR_CODES.DEMO_READ_ONLY, 'Na loja de demonstração isso fica desligado');

/** Pasta da marca da loja no bucket: shops/{shopId}/brand/. */
export const brandFolder = (shopId: string): string => `shops/${shopId}/brand/`;

/**
 * Marca da creche: logo, capa e cor principal. As imagens vão compactadas para o R2 e o banco
 * guarda só a URL pública. Ao trocar ou remover, o arquivo antigo é apagado depois de salvar o
 * novo; se a exclusão falhar, a troca vale e a falha fica no log.
 */
@Injectable()
export class BrandService {
  private readonly logger = new Logger('Marca');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BrandStorage) private readonly storage: BrandStorage,
  ) {}

  async uploadImage(
    p: Principal,
    kind: BrandImageKind,
    file: UploadedImage | undefined,
  ): Promise<Shop> {
    if (p.isDemo) throw demoReadOnly();
    if (!file) throw invalidImage('Envie a imagem no campo "file"');

    let image;
    try {
      image = await processBrandImage(file.buffer, file.mimetype, kind);
    } catch (error) {
      if (error instanceof BrandImageError) throw invalidImage(error.message);
      throw error;
    }
    if (!this.storage.ready) throw unavailable();

    const key = `${brandFolder(p.shopId)}${kind}-${image.hash}.webp`;
    try {
      await this.storage.put(key, image.data, 'image/webp');
    } catch (error) {
      this.logger.error(`Falha ao enviar ${kind} ao R2: ${errorName(error)}`);
      throw unavailable();
    }

    const url = this.storage.publicUrl(key);
    const field = FIELD[kind];
    const before = await this.prisma.shop.findUniqueOrThrow({
      where: { id: p.shopId },
      select: SHOP_SELECT,
    });
    const previous = before[field];

    let shop;
    try {
      shop = await this.prisma.shop.update({
        where: { id: p.shopId },
        data: { [field]: url },
        select: SHOP_SELECT,
      });
    } catch (error) {
      // O banco não mudou: o arquivo novo não serve para nada.
      if (previous !== url) await this.removeQuietly(p.shopId, url);
      throw error;
    }
    if (previous && previous !== url) await this.removeQuietly(p.shopId, previous);
    return toShop(shop);
  }

  async removeImage(p: Principal, kind: BrandImageKind): Promise<Shop> {
    if (p.isDemo) throw demoReadOnly();
    const field = FIELD[kind];
    const before = await this.prisma.shop.findUniqueOrThrow({
      where: { id: p.shopId },
      select: SHOP_SELECT,
    });
    const previous = before[field];
    if (!previous) return toShop(before);
    const shop = await this.prisma.shop.update({
      where: { id: p.shopId },
      data: { [field]: null },
      select: SHOP_SELECT,
    });
    await this.removeQuietly(p.shopId, previous);
    return toShop(shop);
  }

  /** As três cores (ação, barra, destaque). `null` volta ao padrão; campo ausente não muda. */
  async updateColor(p: Principal, input: BrandColorInput): Promise<Shop> {
    if (p.isDemo) throw demoReadOnly();
    const { brandColor, brandBarColor, brandAccentColor } = input;
    const shop = await this.prisma.shop.update({
      where: { id: p.shopId },
      data: {
        brandColor,
        ...(brandBarColor !== undefined && { brandBarColor }),
        ...(brandAccentColor !== undefined && { brandAccentColor }),
      },
      select: SHOP_SELECT,
    });
    return toShop(shop);
  }

  /** Apaga um arquivo da marca da própria loja. Falha não desfaz a troca: só vai para o log. */
  private async removeQuietly(shopId: string, url: string): Promise<void> {
    const key = this.storage.keyOf(url);
    if (!key || !key.startsWith(brandFolder(shopId))) {
      this.logger.warn(
        `Imagem antiga fora da pasta da loja não foi apagada: ${key ?? 'URL externa'}`,
      );
      return;
    }
    try {
      await this.storage.remove(key);
    } catch (error) {
      this.logger.warn(`Falha ao apagar ${key} do R2: ${errorName(error)}`);
    }
  }
}

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : 'desconhecido';

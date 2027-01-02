import { Inject, Injectable, Logger } from '@nestjs/common';
import { ERROR_CODES, type Pet } from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { notFound } from '../../common/not-found.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PetPhotoError, processPetPhoto } from './pet-photo.js';
import { invalidPhoto } from './pet-photo-upload.interceptor.js';
import { PrivateStorage } from './private-storage.js';

const unavailable = (): AppError =>
  new AppError(
    503,
    ERROR_CODES.STORAGE_UNAVAILABLE,
    'Não foi possível guardar a foto agora. Tente de novo em alguns minutos',
  );

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'erro');

/** Quantas pendências o job de nova tentativa pega por rodada. */
const RETRY_BATCH = 100;

export const petPhotoKey = (shopId: string, petId: string, ext: string): string =>
  `shops/${shopId}/pets/${petId}.${ext}`;

/** Quem é o dono do pet na busca: o cliente do tutor (portal) ou só a loja (painel). */
export type PetOwner = { shopId: string; clientId?: string };

/**
 * Foto do pet (PET-35): envio, troca, link assinado e limpeza no bucket privado. O arquivo nunca
 * fica sem dono: se não der para apagá-lo, a chave vai para `pending_r2_deletions` e o job tenta de novo.
 */
@Injectable()
export class PetPhotoService {
  private readonly logger = new Logger(PetPhotoService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PrivateStorage) private readonly storage: PrivateStorage,
  ) {}

  /** Link assinado (expira em até 1 h) gerado na hora; null sem foto ou se o R2 não estiver pronto. */
  async urlFor(photoKey: string | null, ttlSeconds?: number): Promise<string | null> {
    if (!photoKey || !this.storage.ready) return null;
    try {
      return await this.storage.signedUrl(photoKey, ttlSeconds);
    } catch (error) {
      this.logger.warn(`Falha ao assinar o link de ${photoKey}: ${errorName(error)}`);
      return null;
    }
  }

  /**
   * Grava a foto do pet e apaga a anterior se a extensão mudou. Pet de outro tutor ou de outra
   * loja dá 404 e nada é gravado. Foto inválida dá 400 e o pet mantém a anterior.
   */
  async upload(owner: PetOwner, petId: string, file: Buffer | undefined): Promise<Pet> {
    const pet = await this.prisma.pet.findFirst({
      where: {
        id: petId,
        client: { shopId: owner.shopId, ...(owner.clientId ? { id: owner.clientId } : {}) },
      },
      select: { id: true, name: true, species: true, breed: true, photoKey: true, pickupAddress: true },
    });
    if (!pet) throw notFound('Pet');
    if (!file) throw invalidPhoto('Envie uma foto no campo "file"');
    // A foto do pet só vale no R2: o armazenamento de teste perderia o arquivo ao reiniciar.
    if (!this.storage.ready || !this.storage.persistent) throw unavailable();

    let photo;
    try {
      photo = await processPetPhoto(file);
    } catch (error) {
      if (error instanceof PetPhotoError) throw invalidPhoto(error.message);
      throw error;
    }

    const key = petPhotoKey(owner.shopId, pet.id, photo.ext);
    try {
      await this.storage.put(key, photo.data, photo.contentType);
    } catch (error) {
      this.logger.error(`Falha ao enviar a foto do pet ao R2: ${errorName(error)}`);
      throw unavailable();
    }

    try {
      await this.prisma.pet.update({ where: { id: pet.id }, data: { photoKey: key } });
    } catch (error) {
      // O banco falhou: o arquivo novo ficaria sem dono (a menos que sobrescreva o antigo).
      if (key !== pet.photoKey) await this.discard([key]);
      throw error;
    }
    if (pet.photoKey && pet.photoKey !== key) await this.discard([pet.photoKey]);

    return {
      id: pet.id,
      name: pet.name,
      species: pet.species,
      breed: pet.breed,
      pickupAddress: pet.pickupAddress,
      photoUrl: await this.urlFor(key),
    };
  }

  /**
   * Apaga os arquivos no R2 depois que os pets saíram do banco. Se o R2 falhar (ou estiver fora
   * da configuração), a exclusão do pet já valeu: a chave fica registrada para nova tentativa.
   */
  async discard(keys: (string | null | undefined)[]): Promise<void> {
    for (const key of new Set(keys.filter((k): k is string => Boolean(k)))) {
      try {
        if (!this.storage.ready) throw new Error('R2 privado não configurado');
        await this.storage.remove(key);
      } catch (error) {
        this.logger.warn(`Foto ${key} ficou pendente de exclusão: ${errorName(error)}`);
        try {
          await this.prisma.pendingR2Deletion.create({
            data: { key, lastError: errorName(error) },
          });
        } catch (dbError) {
          this.logger.error(`Não foi possível registrar a pendência de ${key}: ${errorName(dbError)}`);
        }
      }
    }
  }

  /** Job de nova tentativa: apaga o que ficou pendente. Devolve quantos arquivos saíram. */
  async retryPending(): Promise<number> {
    // Sem o R2 a fila espera: o armazenamento de teste não apaga arquivos reais do bucket.
    if (!this.storage.ready || !this.storage.persistent) return 0;
    const rows = await this.prisma.pendingR2Deletion.findMany({
      orderBy: { createdAt: 'asc' },
      take: RETRY_BATCH,
    });
    let done = 0;
    for (const row of rows) {
      try {
        await this.storage.remove(row.key);
        await this.prisma.pendingR2Deletion.delete({ where: { id: row.id } });
        done++;
      } catch (error) {
        await this.prisma.pendingR2Deletion.update({
          where: { id: row.id },
          data: { attempts: { increment: 1 }, lastError: errorName(error) },
        });
      }
    }
    return done;
  }
}

import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Appointment, diaryConfigOf, ERROR_CODES } from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PetPhotoError, processPetPhoto } from '../pet-photo/pet-photo.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';
import { invalidPhoto } from '../pet-photo/pet-photo-upload.interceptor.js';
import { PrivateStorage } from '../pet-photo/private-storage.js';
import { AgendaService } from './agenda.service.js';

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'erro');

/** Chave do arquivo: loja/ano/mês/atendimento-código.ext (o código evita reaproveitar o nome). */
export const appointmentPhotoKey = (shopId: string, day: string, id: string, ext: string): string =>
  `${shopId}/${day.slice(0, 4)}/${day.slice(5, 7)}/${id}-${randomUUID().slice(0, 8)}.${ext}`;

/**
 * Foto do pet pronto no atendimento (PET-235): uma por atendimento, só com o atendimento em
 * andamento ou pronto, no bucket privado. O banco guarda só a chave; a leitura é por link de 10 min.
 */
@Injectable()
export class AppointmentPhotoService {
  private readonly logger = new Logger(AppointmentPhotoService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(PrivateStorage) private readonly storage: PrivateStorage,
    @Inject(PetPhotoService) private readonly photos: PetPhotoService,
    @Inject(AgendaService) private readonly agenda: AgendaService,
  ) {}

  async upload(shopId: string, id: string, file: Buffer | undefined): Promise<Appointment> {
    const current = await this.prisma.appointment.findFirst({
      where: { id, shopId },
      select: { status: true, photoKey: true },
    });
    if (!current) throw notFound('Atendimento');
    // PET-236: com o momento "Banho" desligado, a foto nova não entra; o que já foi gravado fica.
    const cfg = diaryConfigOf(
      await this.prisma.shopDiaryConfig.findUnique({ where: { shopId }, select: { momentBanho: true } }),
    );
    if (!cfg.momentBanho) {
      throw new AppError(
        409,
        ERROR_CODES.DIARY_OPTION_OFF,
        'O momento "Banho" está desligado na configuração do diário. Ligue em Configuração para registrar a foto',
      );
    }
    if (!['em_atendimento', 'pronto'].includes(current.status)) {
      throw new AppError(
        409,
        ERROR_CODES.INVALID_STATUS,
        'A foto só entra com o atendimento em andamento ou pronto',
      );
    }
    if (!file) throw invalidPhoto('Envie uma foto no campo "file"');
    let photo;
    try {
      photo = await processPetPhoto(file);
    } catch (error) {
      if (error instanceof PetPhotoError) throw invalidPhoto(error.message);
      throw error;
    }

    const key = appointmentPhotoKey(shopId, localDay(this.clock.now(), this.env.SHOP_TIMEZONE), id, photo.ext);
    try {
      await this.storage.put(key, photo.data, photo.contentType);
    } catch (error) {
      this.logger.error(`Falha ao enviar a foto do atendimento ao R2: ${errorName(error)}`);
      throw new AppError(
        502,
        ERROR_CODES.STORAGE_UNAVAILABLE,
        'Não foi possível guardar a foto agora. O atendimento não mudou; tente de novo em alguns minutos',
      );
    }
    // Condicional no status e na chave lida: se outro envio ou remoção passou na frente, o arquivo
    // novo não fica solto (descartado abaixo) e a troca não deixa o antigo sem dono.
    let count = 0;
    try {
      ({ count } = await this.prisma.appointment.updateMany({
        where: { id, shopId, status: { in: ['em_atendimento', 'pronto'] }, photoKey: current.photoKey },
        data: { photoKey: key },
      }));
    } catch (error) {
      await this.photos.discard([key]);
      throw error;
    }
    if (count !== 1) {
      await this.photos.discard([key]);
      throw new AppError(409, ERROR_CODES.INVALID_STATUS, 'O atendimento mudou. Atualize a agenda.');
    }
    await this.photos.discard([current.photoKey]);
    return this.agenda.get(shopId, id);
  }

  async remove(shopId: string, id: string): Promise<Appointment> {
    const current = await this.prisma.appointment.findFirst({
      where: { id, shopId },
      select: { photoKey: true },
    });
    if (!current) throw notFound('Atendimento');
    if (current.photoKey) {
      // Só limpa se a chave ainda é a lida: um envio que trocou a foto no meio não é desfeito.
      const { count } = await this.prisma.appointment.updateMany({
        where: { id, shopId, photoKey: current.photoKey },
        data: { photoKey: null },
      });
      if (count !== 1) {
        throw new AppError(409, ERROR_CODES.INVALID_STATUS, 'A foto mudou. Atualize a agenda.');
      }
      await this.photos.discard([current.photoKey]);
    }
    return this.agenda.get(shopId, id);
  }
}

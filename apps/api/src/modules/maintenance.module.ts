import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { AuthModule } from './auth/auth.module.js';
import { TokensService } from './auth/tokens.service.js';
import { PetPhotoModule } from './pet-photo/pet-photo.module.js';
import { PetPhotoService } from './pet-photo/pet-photo.service.js';

/** Rotinas de limpeza: refresh tokens vencidos saem do banco uma vez por dia. */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);
  constructor(
    @Inject(TokensService) private readonly tokens: TokensService,
    @Inject(PetPhotoService) private readonly petPhotos: PetPhotoService,
  ) {}

  @Cron('30 4 * * *', { timeZone: 'America/Sao_Paulo' })
  async purgeTokens(): Promise<void> {
    const count = await this.tokens.purgeExpired();
    this.logger.log(`Refresh tokens vencidos removidos: ${count}`);
  }

  /** Tenta de novo apagar, a cada hora, os arquivos do R2 que não saíram junto com o pet (PET-35). */
  @Cron('15 * * * *', { timeZone: 'America/Sao_Paulo' })
  async retryPendingR2Deletions(): Promise<void> {
    const count = await this.petPhotos.retryPending();
    if (count > 0) this.logger.log(`Arquivos pendentes apagados do R2: ${count}`);
  }
}

@Module({ imports: [AuthModule, PetPhotoModule], providers: [MaintenanceService] })
export class MaintenanceModule {}

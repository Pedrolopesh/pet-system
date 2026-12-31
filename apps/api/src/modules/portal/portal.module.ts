import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { ENV, type Env } from '../../config/env.js';
import { CalendarModule } from '../calendar/calendar.module.js';
import { CapacityModule } from '../capacity/capacity.module.js';
import { DiaryModule } from '../diary/diary.module.js';
import { NotificationsModule } from '../notifications/notifications.controller.js';
import { PackageBalanceModule } from '../packages/package-balance.module.js';
import { PetPhotoModule } from '../pet-photo/pet-photo.module.js';
import { AvailabilityService } from './availability.service.js';
import { PublicShopController, TutorController } from './portal.controller.js';
import { TutorGuard } from './tutor.guard.js';
import { TutorService } from './tutor.service.js';
import { TutorAuthService } from './tutor-auth.service.js';

@Module({
  imports: [
    CalendarModule,
    CapacityModule,
    PackageBalanceModule,
    DiaryModule,
    // Foto do pet (PET-35): link assinado no TutorMe e envio pelo portal.
    PetPhotoModule,
    // O código de login do tutor sai pelo outbox da central (reenvio em falha).
    NotificationsModule,
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_ACCESS_SECRET,
        signOptions: { algorithm: 'HS256' },
      }),
    }),
  ],
  controllers: [PublicShopController, TutorController],
  providers: [AvailabilityService, TutorAuthService, TutorService, TutorGuard],
  // O guard do atendimento (PET-14) confere o mesmo token do portal, sem exigir agendamento online.
  exports: [TutorAuthService, TutorService],
})
export class PortalModule {}

import { Module } from '@nestjs/common';

import { NotificationsModule } from '../notifications/notifications.controller.js';
import { PortalModule } from '../portal/portal.module.js';
import { TutorGuard } from '../portal/tutor.guard.js';
import { CarStaffController, CarTutorController } from './car.controller.js';
import { CarService } from './car.service.js';
import { TransportController } from './transport.controller.js';
import { TransportService } from './transport.service.js';

@Module({
  imports: [NotificationsModule, PortalModule],
  controllers: [TransportController, CarStaffController, CarTutorController],
  providers: [TransportService, CarService, TutorGuard],
  exports: [TransportService],
})
export class TransportModule {}

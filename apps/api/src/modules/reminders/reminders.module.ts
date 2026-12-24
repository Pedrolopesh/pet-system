import { Module } from '@nestjs/common';

import { ClinicModule } from '../clinic/clinic.controller.js';
import { NotificationsModule } from '../notifications/notifications.controller.js';
import { VaccineRemindersController } from './reminders.controller.js';
import { VaccineRemindersService } from './reminders.service.js';

@Module({
  imports: [ClinicModule, NotificationsModule],
  controllers: [VaccineRemindersController],
  providers: [VaccineRemindersService],
})
export class RemindersModule {}

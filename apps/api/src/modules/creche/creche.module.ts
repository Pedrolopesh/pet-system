import { Module } from '@nestjs/common';

import { CalendarModule } from '../calendar/calendar.module.js';
import { CapacityModule } from '../capacity/capacity.module.js';
import { PackageBalanceModule } from '../packages/package-balance.module.js';
import { CrecheController } from './creche.controller.js';
import { CrecheDayService } from './creche-day.service.js';
import { CrecheService } from './creche.service.js';

@Module({
  imports: [CapacityModule, CalendarModule, PackageBalanceModule],
  controllers: [CrecheController],
  providers: [CrecheService, CrecheDayService],
  exports: [CrecheService],
})
export class CrecheModule {}

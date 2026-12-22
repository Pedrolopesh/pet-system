import { Module } from '@nestjs/common';

import { AgendaModule } from '../agenda/agenda.controller.js';
import { CalendarModule } from '../calendar/calendar.module.js';
import { CapacityModule } from '../capacity/capacity.module.js';
import { PackageBalanceModule } from '../packages/package-balance.module.js';
import { CrecheController } from './creche.controller.js';
import { CrecheService } from './creche.service.js';
import { CrecheDayService } from './creche-day.service.js';
import { CrecheVagasService } from './creche-vagas.service.js';

@Module({
  imports: [AgendaModule, CapacityModule, CalendarModule, PackageBalanceModule],
  controllers: [CrecheController],
  providers: [CrecheService, CrecheDayService, CrecheVagasService],
  exports: [CrecheService],
})
export class CrecheModule {}

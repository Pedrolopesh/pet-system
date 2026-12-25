import { Module } from '@nestjs/common';

import { AgendaModule } from '../agenda/agenda.controller.js';
import { CalendarModule } from '../calendar/calendar.module.js';
import { CapacityModule } from '../capacity/capacity.module.js';
import { PackageBalanceModule } from '../packages/package-balance.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { CrecheController } from './creche.controller.js';
import { CrecheService } from './creche.service.js';
import { CrecheDayService } from './creche-day.service.js';
import { CrechePacotesService } from './creche-pacotes.service.js';
import { CrechePetsService } from './creche-pets.service.js';
import { CrechePlantaService } from './creche-planta.service.js';
import { CrecheTurmasService } from './creche-turmas.service.js';
import { CrecheVagasService } from './creche-vagas.service.js';

@Module({
  imports: [AgendaModule, CapacityModule, CalendarModule, PackageBalanceModule, SalesModule],
  controllers: [CrecheController],
  providers: [
    CrecheService,
    CrecheDayService,
    CrechePlantaService,
    CrecheTurmasService,
    CrecheVagasService,
    CrechePetsService,
    CrechePacotesService,
  ],
  exports: [CrecheService],
})
export class CrecheModule {}

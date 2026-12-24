import {
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  agendaQuerySchema,
  type Appointment,
  appointmentInputSchema,
  appointmentStatusInputSchema,
  appointmentUpdateSchema,
  can,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CapacityModule } from '../capacity/capacity.module.js';
import { PackageBalanceModule } from '../packages/package-balance.module.js';
import { RulesService } from '../rules/rules.service.js';
import { type Actor,AgendaService } from './agenda.service.js';

@Controller('appointments')
export class AgendaController {
  constructor(
    @Inject(AgendaService) private readonly agenda: AgendaService,
    @Inject(RulesService) private readonly rules: RulesService,
  ) {}

  @Get()
  list(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(agendaQuerySchema)) q: z.infer<typeof agendaQuerySchema>,
  ): Promise<Appointment[]> {
    return this.agenda.list(p.shopId, q.from, q.days, q.employeeId);
  }

  @Get(':id')
  get(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Appointment> {
    return this.agenda.get(p.shopId, id);
  }

  @Post()
  create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(appointmentInputSchema))
    body: z.infer<typeof appointmentInputSchema>,
  ): Promise<Appointment> {
    // Pela agenda, dia acima do mensal só entra com a diária avulsa aceita (PET-76).
    return this.agenda.create(p.shopId, body, { ...actor(p), askSingle: !body.single });
  }

  @Patch(':id')
  update(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(appointmentUpdateSchema))
    body: z.infer<typeof appointmentUpdateSchema>,
  ): Promise<Appointment> {
    return this.agenda.update(p.shopId, id, body, { ...actor(p), askSingle: !body.single });
  }

  @Post(':id/status')
  async status(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(appointmentStatusInputSchema))
    body: z.infer<typeof appointmentStatusInputSchema>,
  ): Promise<Appointment> {
    if (body.status === 'confirmado') await this.rules.assertCanConfirm(p.shopId, p.role);
    return this.agenda.setStatus(p.shopId, id, body.status);
  }
}

@Module({ imports: [CapacityModule, PackageBalanceModule], controllers: [AgendaController], providers: [AgendaService], exports: [AgendaService] })
export class AgendaModule {}

/** Quem pode encaixar acima do limite: dono e gerente (permissão overbook). */
const actor = (p: Principal): Actor => ({
  id: p.userId,
  allow: can(p.role, 'overbook'),
});

import { Body, Controller, Get, Inject, Patch } from '@nestjs/common';
import { type VaccineReminderSettings, vaccineReminderSchema } from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { VaccineRemindersService } from './reminders.service.js';

/** Aviso de vacina: toda a equipe lê; dono e gerente mudam. */
@Controller('vaccine-reminders')
export class VaccineRemindersController {
  constructor(
    @Inject(VaccineRemindersService) private readonly reminders: VaccineRemindersService,
  ) {}

  @Get()
  get(@CurrentPrincipal() p: Principal): Promise<VaccineReminderSettings> {
    return this.reminders.get(p.shopId);
  }

  @Patch()
  @RequiresPermission('manageShop')
  update(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(vaccineReminderSchema)) body: z.infer<typeof vaccineReminderSchema>,
  ): Promise<VaccineReminderSettings> {
    return this.reminders.update(p.shopId, p.isDemo, body);
  }
}

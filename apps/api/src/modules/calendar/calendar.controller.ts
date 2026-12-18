import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { type CalendarItem, calendarItemSchema } from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CalendarService } from './calendar.service.js';

type Input = z.output<typeof calendarItemSchema>;

@Controller('calendario')
export class CalendarController {
  constructor(@Inject(CalendarService) private readonly calendar: CalendarService) {}

  /** Qualquer pessoa da equipe vê; só dono e gerente mexem. */
  @Get()
  list(@CurrentPrincipal() p: Principal): Promise<CalendarItem[]> {
    return this.calendar.list(p.shopId);
  }

  @Post()
  @RequiresPermission('manageShop')
  create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(calendarItemSchema)) body: Input,
  ): Promise<CalendarItem> {
    return this.calendar.create(p.shopId, body);
  }

  @Patch(':id')
  @RequiresPermission('manageShop')
  update(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(calendarItemSchema)) body: Input,
  ): Promise<CalendarItem> {
    return this.calendar.update(p.shopId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequiresPermission('manageShop')
  remove(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.calendar.remove(p.shopId, id);
  }
}

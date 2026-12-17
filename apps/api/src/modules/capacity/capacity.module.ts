import {
  Body,
  Controller,
  Delete,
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
  type CapacityException,
  capacityExceptionEditSchema,
  type CapacityExceptionInput,
  capacityExceptionInputSchema,
  capacityPeriodQuerySchema,
  type CapacitySettings,
  capacitySettingsSchema,
  type DayOccupancy,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CapacityService } from './capacity.service.js';

/** Vagas, lugares e exceções da creche (PET-4). */
@Controller('capacity')
export class CapacityController {
  constructor(@Inject(CapacityService) private readonly capacity: CapacityService) {}

  /** Toda a equipe vê os limites; só dono e gerente editam. */
  @Get('settings')
  settings(@CurrentPrincipal() p: Principal): Promise<CapacitySettings> {
    return this.capacity.limits(p.shopId);
  }

  @Patch('settings')
  @RequiresPermission('manageShop')
  setSettings(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(capacitySettingsSchema))
    body: z.infer<typeof capacitySettingsSchema>,
  ): Promise<CapacitySettings> {
    return this.capacity.setLimits(p.shopId, body);
  }

  @Get('exceptions')
  listExceptions(@CurrentPrincipal() p: Principal): Promise<CapacityException[]> {
    return this.capacity.listExceptions(p.shopId);
  }

  @Post('exceptions')
  @RequiresPermission('manageShop')
  createException(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(capacityExceptionInputSchema))
    body: CapacityExceptionInput,
  ): Promise<CapacityException> {
    return this.capacity.createException(p.shopId, body);
  }

  @Patch('exceptions/:id')
  @RequiresPermission('manageShop')
  updateException(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(capacityExceptionEditSchema))
    body: z.infer<typeof capacityExceptionEditSchema>,
  ): Promise<CapacityException> {
    return this.capacity.updateException(p.shopId, id, body);
  }

  @Delete('exceptions/:id')
  @RequiresPermission('manageShop')
  async deleteException(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.capacity.deleteException(p.shopId, id);
  }

  /** Ocupação por dia: todos da equipe podem consultar. */
  @Get('occupancy')
  occupancy(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(capacityPeriodQuerySchema))
    q: z.infer<typeof capacityPeriodQuerySchema>,
  ): Promise<DayOccupancy[]> {
    return this.capacity.occupancy(p.shopId, q.from, q.days);
  }
}

// Exporta o serviço: a agenda e o portal usam a checagem de vagas na transação da reserva.
@Module({ controllers: [CapacityController], providers: [CapacityService], exports: [CapacityService] })
export class CapacityModule {}
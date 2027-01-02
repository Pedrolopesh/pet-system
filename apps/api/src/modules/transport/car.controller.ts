import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import {
  carForecastInputSchema,
  carStateInputSchema,
  type CarStatus,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentTutor, TutorGuard } from '../portal/tutor.guard.js';
import type { TutorClaims } from '../portal/tutor-auth.service.js';
import { CarService } from './car.service.js';

/** A equipe avança o estado do carro e ajusta a previsão na agenda (qualquer usuário da loja). */
@Controller('appointments')
export class CarStaffController {
  constructor(@Inject(CarService) private readonly car: CarService) {}

  @Get(':id/car')
  status(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<CarStatus> {
    return this.car.status(p.shopId, id);
  }

  /** Correção pela equipe: só dono e gerente. O estado normal vem das marcações do motorista. */
  @Patch(':id/car')
  @RequiresPermission('manageShop')
  advance(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(carStateInputSchema)) body: z.infer<typeof carStateInputSchema>,
  ): Promise<CarStatus> {
    return this.car.advance(p.shopId, id, body.state);
  }

  @Patch(':id/car-forecast')
  forecast(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(carForecastInputSchema)) body: z.infer<typeof carForecastInputSchema>,
  ): Promise<CarStatus> {
    return this.car.setForecast(p.shopId, id, body);
  }
}

/** Portal do tutor (telas 10 e 11): o carro de hoje para os pets dele. */
@Public()
@UseGuards(TutorGuard)
@Controller('tutor/transport')
export class CarTutorController {
  constructor(@Inject(CarService) private readonly car: CarService) {}

  @Get('car')
  today(@CurrentTutor() t: TutorClaims): Promise<CarStatus[]> {
    if (!t.clientId) return Promise.resolve([]);
    return this.car.forTutor(t.shopId, t.clientId);
  }
}

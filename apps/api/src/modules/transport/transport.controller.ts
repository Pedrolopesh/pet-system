import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  type TransportRoute,
  transportRouteQuerySchema,
  transportRouteReorderSchema,
  type TransportSettings,
  transportSettingsSchema,
  transportStopMarkSchema,
} from '@petsystem/contracts';
import { ERROR_CODES } from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { TransportService } from './transport.service.js';

/** Transporte do dia (PET-191): configuração por loja e rota do dia com previsão por pet. */
@Controller('transport')
export class TransportController {
  constructor(@Inject(TransportService) private readonly transport: TransportService) {}

  @Get('settings')
  settings(@CurrentPrincipal() p: Principal): Promise<TransportSettings> {
    return this.transport.settings(p.shopId);
  }

  /** Só dono e gerente editam a configuração. Valor fora da regra devolve 422. */
  @Patch('settings')
  @RequiresPermission('manageShop')
  setSettings(
    @CurrentPrincipal() p: Principal,
    @Body() raw: unknown,
  ): Promise<TransportSettings> {
    const parsed = transportSettingsSchema.safeParse(raw);
    if (!parsed.success)
      throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'Dados inválidos', {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    return this.transport.setSettings(p.shopId, parsed.data);
  }

  /** Rota do dia (ida ou volta): qualquer usuário logado consulta. */
  @Get('routes')
  route(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(transportRouteQuerySchema))
    q: z.infer<typeof transportRouteQuerySchema>,
  ): Promise<TransportRoute> {
    return this.transport.getRoute(p.shopId, q.day, q.leg);
  }

  /** Reordena a rota: qualquer usuário logado. */
  @Post('routes/reorder')
  reorder(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(transportRouteReorderSchema))
    body: z.infer<typeof transportRouteReorderSchema>,
  ): Promise<TransportRoute> {
    return this.transport.reorder(p.shopId, body.day, body.leg, body.stopIds);
  }

  /** Marca uma parada (peguei, entreguei ou pulada): qualquer usuário logado. */
  @Patch('stops/:id')
  markStop(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(transportStopMarkSchema))
    body: z.infer<typeof transportStopMarkSchema>,
  ): Promise<TransportRoute> {
    return this.transport.markStop(p.shopId, id, body.status);
  }
}

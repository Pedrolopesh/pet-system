import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type DriverInvite,
  driverInviteSchema,
  type DriverListItem,
  type DriverRouteToday,
  type DriverSession,
  driverVerifySchema,
} from '@petsystem/contracts';
import { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { DriverAuthService, type DriverClaims } from './driver-auth.service.js';
import { CurrentDriver, DriverGuard } from './driver.guard.js';

/** Limite das rotas de código: o mesmo das rotas de login do tutor (variável de ambiente). */
const codeLimit = {
  default: { limit: () => Number(process.env.THROTTLE_AUTH_LIMIT ?? 10), ttl: 60_000 },
};

/**
 * Convite do motorista: só o dono. Na loja de demonstração vale (exceção ao somente leitura), e
 * por isso não confere `isDemo`.
 */
@Controller('account/drivers')
export class DriverAccountController {
  constructor(@Inject(DriverAuthService) private readonly auth: DriverAuthService) {}

  @Get()
  @RequiresPermission('manageAccount')
  list(@CurrentPrincipal() p: Principal): Promise<DriverListItem[]> {
    return this.auth.list(p.shopId);
  }

  @Post()
  @RequiresPermission('manageAccount')
  invite(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(driverInviteSchema)) body: z.infer<typeof driverInviteSchema>,
  ): Promise<DriverInvite> {
    return this.auth.invite(p.shopId, body);
  }

  @Post(':id/code')
  @RequiresPermission('manageAccount')
  reissue(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodValidationPipe(z.uuid())) id: string,
  ): Promise<DriverInvite> {
    return this.auth.reissue(p.shopId, id);
  }
}

@Public()
@Controller('public/shops/:slug/driver')
export class DriverPublicController {
  constructor(@Inject(DriverAuthService) private readonly auth: DriverAuthService) {}

  @Post('verify')
  @HttpCode(200)
  @Throttle(codeLimit)
  verify(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(driverVerifySchema)) body: z.infer<typeof driverVerifySchema>,
  ): Promise<DriverSession> {
    return this.auth.verify(slug.slice(0, 40), body.phone, body.code);
  }
}

/** Única área do motorista: a rota do dia. Token próprio (DriverGuard), sem acesso à loja. */
@Public()
@UseGuards(DriverGuard)
@Controller('driver')
export class DriverRouteController {
  constructor(@Inject(DriverAuthService) private readonly auth: DriverAuthService) {}

  @Get('route/today')
  today(@CurrentDriver() driver: DriverClaims): Promise<DriverRouteToday> {
    return this.auth.routeToday(driver);
  }
}

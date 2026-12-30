import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ERROR_CODES } from '@petsystem/contracts';
import type { Request } from 'express';

import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DriverAuthService, type DriverClaims } from './driver-auth.service.js';

type DriverRequest = Request & { driver: DriverClaims };

/**
 * Guard das rotas do motorista (a rota do dia, nos cards seguintes). O token do motorista tem
 * audiência própria: não abre a área da loja nem o portal do tutor, e o deles não abre esta.
 */
@Injectable()
export class DriverGuard implements CanActivate {
  constructor(
    @Inject(DriverAuthService) private readonly auth: DriverAuthService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<DriverRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const unauthorized = new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Entre de novo com o código');
    if (!token) throw unauthorized;
    let claims: DriverClaims;
    try {
      claims = await this.auth.verifyToken(token);
    } catch {
      throw unauthorized;
    }
    const driver = await this.prisma.driver.findFirst({
      where: { id: claims.driverId, shopId: claims.shopId },
      select: { id: true },
    });
    if (!driver) throw unauthorized;
    req.driver = claims;
    return true;
  }
}

export const CurrentDriver = createParamDecorator(
  (_d: unknown, ctx: ExecutionContext): DriverClaims =>
    ctx.switchToHttp().getRequest<DriverRequest>().driver,
);

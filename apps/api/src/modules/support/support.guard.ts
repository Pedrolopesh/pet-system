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
import { TutorAuthService, type TutorClaims } from '../portal/tutor-auth.service.js';

type SupportRequest = Request & { tutor: TutorClaims };

/**
 * Guard das rotas de atendimento do tutor: o mesmo token do portal, mas a aba "Fale com a creche"
 * é aberta a qualquer tutor logado, mesmo com o agendamento online desligado. Confere que o tutor
 * (ou a conta) ainda existe na loja — a conversa nunca atravessa lojas.
 */
@Injectable()
export class SupportTutorGuard implements CanActivate {
  constructor(
    @Inject(TutorAuthService) private readonly auth: TutorAuthService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<SupportRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const unauthorized = new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Entre de novo no portal');
    if (!token) throw unauthorized;
    let claims: TutorClaims;
    try {
      claims = await this.auth.verifyToken(token);
    } catch {
      throw unauthorized;
    }
    if (claims.clientId) {
      const client = await this.prisma.client.findFirst({
        where: { id: claims.clientId, shopId: claims.shopId },
        select: { id: true },
      });
      if (!client) throw unauthorized;
    }
    req.tutor = claims;
    return true;
  }
}

export const CurrentSupportTutor = createParamDecorator(
  (_d: unknown, ctx: ExecutionContext): TutorClaims =>
    ctx.switchToHttp().getRequest<SupportRequest>().tutor,
);
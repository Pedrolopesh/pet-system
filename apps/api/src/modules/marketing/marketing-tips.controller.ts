import { BadRequestException, Controller, Get, Inject, Query } from '@nestjs/common';
import {
  buildMarketingTips,
  type MarketingTips,
  tipSegmentSchema,
  tipSegmentsFor,
} from '@petsystem/contracts';

import { Clock } from '../../common/clock.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Dicas de marketing (PET-17): leitura da dica da semana. Só dono e gerente (`publishMarketing`,
 * checado aqui no servidor); atendente recebe 403. Biblioteca fixa no contrato: sem banco de dicas,
 * sem chamada à Meta.
 */
@Controller('marketing/dicas')
@RequiresPermission('publishMarketing')
export class MarketingTipsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  @Get()
  async tips(
    @CurrentPrincipal() p: Principal,
    @Query('segmento') segmento?: string,
  ): Promise<MarketingTips> {
    const shop = await this.prisma.shop.findUniqueOrThrow({
      where: { id: p.shopId },
      select: { businessTypes: true },
    });
    const allowed = tipSegmentsFor(shop.businessTypes);
    let segment = allowed[0]!;
    if (segmento !== undefined) {
      const parsed = tipSegmentSchema.safeParse(segmento);
      if (!parsed.success || !allowed.includes(parsed.data)) {
        throw new BadRequestException('Segmento de dicas inválido para esta loja');
      }
      segment = parsed.data;
    }
    return buildMarketingTips(segment, allowed, this.clock.now());
  }
}

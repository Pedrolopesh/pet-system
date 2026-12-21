import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DEFAULT_SHOP_RULES,
  ERROR_CODES,
  type ShopRules,
  type ShopRulesInput,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { defined } from '../../common/defined.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const SELECT = {
  daycareSlots: true,
  boardingSlots: true,
  vanSeats: true,
  overbookPercent: true,
} as const;

/**
 * Regras da creche por loja (PET-41). Sem linha salva valem os padrões do contrato.
 * PET-4, PET-30 e PET-31 leem os números por aqui.
 */
@Injectable()
export class RulesService {
  private readonly log = new Logger(RulesService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(shopId: string): Promise<ShopRules> {
    const row = await this.prisma.shopRules.findUnique({ where: { shopId }, select: SELECT });
    return row ?? { ...DEFAULT_SHOP_RULES };
  }

  /** Para a checagem de vagas: se a leitura falhar, usa os padrões para não travar o dia. */
  async forCheck(shopId: string): Promise<ShopRules> {
    try {
      return await this.get(shopId);
    } catch (error) {
      this.log.warn(`regras da loja ${shopId} indisponíveis, usando os padrões: ${String(error)}`);
      return { ...DEFAULT_SHOP_RULES };
    }
  }

  /** Grava só o que veio; o resto fica como está (ou no padrão, se a loja nunca salvou). */
  async update(shopId: string, isDemo: boolean, input: ShopRulesInput): Promise<ShopRules> {
    if (isDemo) {
      throw new AppError(
        403,
        ERROR_CODES.DEMO_READ_ONLY,
        'Na loja de demonstração isso fica desligado',
      );
    }
    const patch = defined(input);
    return this.prisma.shopRules.upsert({
      where: { shopId },
      create: { shopId, ...DEFAULT_SHOP_RULES, ...patch },
      update: patch,
      select: SELECT,
    });
  }
}

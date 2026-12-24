import { Body, Controller, Get, Global, Inject, Module, Patch } from '@nestjs/common';
import { type ConfirmationAccess, type ShopRules, shopRulesSchema } from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { RulesService } from './rules.service.js';

/** Regras da creche: só dono e gerente leem e salvam (PET-76). */
@Controller('account/rules')
export class RulesController {
  constructor(@Inject(RulesService) private readonly rules: RulesService) {}

  /** Toda a equipe consulta se pode confirmar e quem chamar. */
  @Get('confirmacao')
  confirmation(@CurrentPrincipal() p: Principal): Promise<ConfirmationAccess> {
    return this.rules.confirmationAccess(p.shopId, p.role);
  }

  @Get()
  @RequiresPermission('manageShop')
  get(@CurrentPrincipal() p: Principal): Promise<ShopRules> {
    return this.rules.get(p.shopId);
  }

  @Patch()
  @RequiresPermission('manageShop')
  update(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(shopRulesSchema)) body: z.infer<typeof shopRulesSchema>,
  ): Promise<ShopRules> {
    return this.rules.update(p.shopId, p.isDemo, body);
  }
}

@Global()
@Module({ controllers: [RulesController], providers: [RulesService], exports: [RulesService] })
export class RulesModule {}

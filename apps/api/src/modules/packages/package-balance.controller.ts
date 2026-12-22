import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import { type ClientBalance, type PetBalance } from '@petsystem/contracts';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { PackageBalanceService } from './package-balance.service.js';

/** Saldo de pacote e mensal (PET-44): ficha do pet e tela de clientes. */
@Controller('packages')
export class PackageBalanceController {
  constructor(@Inject(PackageBalanceService) private readonly balance: PackageBalanceService) {}

  /** null se o pet não tem saldo em vigor (sem compra, vencido ou zerado). */
  @Get('pets/:id/balance')
  petBalance(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PetBalance | null> {
    return this.balance.petBalance(p.shopId, id);
  }

  @Get('clients/:id/balance')
  clientBalance(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClientBalance> {
    return this.balance.clientBalance(p.shopId, id);
  }
}

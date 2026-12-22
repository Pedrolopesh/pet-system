import { Module } from '@nestjs/common';

import { PackageBalanceController } from './package-balance.controller.js';
import { PackageBalanceService } from './package-balance.service.js';

// Exporta o serviço: a venda grava as compras e a agenda baixa o saldo no atendimento concluído.
@Module({
  controllers: [PackageBalanceController],
  providers: [PackageBalanceService],
  exports: [PackageBalanceService],
})
export class PackageBalanceModule {}

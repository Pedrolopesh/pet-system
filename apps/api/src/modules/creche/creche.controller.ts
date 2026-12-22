import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  type CrechePainel,
  type EntryPrep,
  type EntryResult,
  entrySchema,
  type ExitPrep,
  type ExitResult,
  exitSchema,
  type Hoje,
  type HojeSearchHit,
  searchQuerySchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CrecheService } from './creche.service.js';
import { CrecheDayService } from './creche-day.service.js';

@Controller('creche')
export class CrecheController {
  constructor(
    @Inject(CrecheService) private readonly creche: CrecheService,
    @Inject(CrecheDayService) private readonly day: CrecheDayService,
  ) {}

  /** Painel do dono: hoje, próximos 7 dias e o que falta resolver. */
  @Get('painel')
  painel(@CurrentPrincipal() p: Principal): Promise<CrechePainel> {
    return this.creche.painel(p.shopId);
  }

  /** "Hoje na creche": quem chega, quem está, vagas e alerta de vacina. */
  @Get('hoje')
  hoje(@CurrentPrincipal() p: Principal): Promise<Hoje> {
    return this.day.hoje(p.shopId);
  }

  @Get('busca')
  busca(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(searchQuerySchema)) query: z.output<typeof searchQuerySchema>,
  ): Promise<HojeSearchHit[]> {
    return this.day.search(p.shopId, query.q);
  }

  @Get('entrada/:petId')
  entryPrep(
    @CurrentPrincipal() p: Principal,
    @Param('petId', ParseUUIDPipe) petId: string,
  ): Promise<EntryPrep> {
    return this.day.entryPrep(p.shopId, petId);
  }

  @Post('entrada')
  entry(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(entrySchema)) body: z.output<typeof entrySchema>,
  ): Promise<EntryResult> {
    return this.day.entry(p.shopId, p.userId, body);
  }

  @Get('saida/:id')
  exitPrep(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ExitPrep> {
    return this.day.exitPrep(p.shopId, id);
  }

  @Post('saida')
  exit(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(exitSchema)) body: z.output<typeof exitSchema>,
  ): Promise<ExitResult> {
    return this.day.exit(p.shopId, p.userId, body);
  }
}

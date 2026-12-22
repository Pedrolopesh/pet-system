import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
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
  type ReleaseResult,
  releaseSchema,
  type ReservePet,
  type ReserveResult,
  reserveSchema,
  searchQuerySchema,
  type VagasDayDetail,
  type VagasWeek,
  type WaitEntry,
  waitSchema,
  weekQuerySchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CrecheService } from './creche.service.js';
import { CrecheDayService } from './creche-day.service.js';
import { CrecheVagasService } from './creche-vagas.service.js';

@Controller('creche')
export class CrecheController {
  constructor(
    @Inject(CrecheService) private readonly creche: CrecheService,
    @Inject(CrecheVagasService) private readonly vagas: CrecheVagasService,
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

  /* ---------- Agenda de vagas ---------- */

  @Get('vagas')
  week(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(weekQuerySchema)) query: z.output<typeof weekQuerySchema>,
  ): Promise<VagasWeek> {
    return this.vagas.week(p.shopId, query.from);
  }

  @Get('vagas/dia/:day')
  vagasDay(@CurrentPrincipal() p: Principal, @Param('day') day: string): Promise<VagasDayDetail> {
    return this.vagas.detail(p.shopId, dayParam(day));
  }

  @Get('vagas/pet/:petId')
  vagasPet(
    @CurrentPrincipal() p: Principal,
    @Param('petId', ParseUUIDPipe) petId: string,
  ): Promise<ReservePet> {
    return this.vagas.petInfo(p.shopId, petId);
  }

  @Post('vagas/reservar')
  reserve(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(reserveSchema)) body: z.output<typeof reserveSchema>,
  ): Promise<ReserveResult> {
    return this.vagas.reserve(p.shopId, body);
  }

  @Post('vagas/liberar')
  release(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(releaseSchema)) body: z.output<typeof releaseSchema>,
  ): Promise<ReleaseResult> {
    return this.vagas.release(p.shopId, body);
  }

  @Post('vagas/espera')
  addWait(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(waitSchema)) body: z.output<typeof waitSchema>,
  ): Promise<WaitEntry[]> {
    return this.vagas.addWait(p.shopId, body);
  }

  @Delete('vagas/espera/:id')
  @HttpCode(200)
  removeWait(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WaitEntry[]> {
    return this.vagas.removeWait(p.shopId, id);
  }

  @Post('vagas/espera/:id/reservar')
  promote(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ReserveResult> {
    return this.vagas.promote(p.shopId, id);
  }
}

/** Dia na URL: AAAA-MM-DD ou 400. */
function dayParam(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BadRequestException('Dia inválido');
  return day;
}

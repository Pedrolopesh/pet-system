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
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  authorizedSchema,
  can,
  type CloseDayResult,
  closeDaySchema,
  type CrechePainel,
  type EntryPrep,
  entryPrepQuerySchema,
  type EntryResult,
  entrySchema,
  type ExitPrep,
  type ExitResult,
  exitSchema,
  type Hoje,
  hojeQuerySchema,
  type HojeSearchHit,
  type MoveRoomResult,
  moveRoomSchema,
  type Pacotes,
  petEditSchema,
  type PetFicha,
  type PetList,
  petPickupSchema,
  type PetSizeResult,
  petSizeSchema,
  petsQuerySchema,
  type PlantaConfig,
  plantaConfigSchema,
  promoteSchema,
  readySchema,
  type ReleaseResult,
  releaseSchema,
  type ReopenDayResult,
  type ReservePet,
  reservePetQuerySchema,
  type ReserveResult,
  reserveSchema,
  searchQuerySchema,
  type SellPackageResult,
  sellPackageSchema,
  type TermResult,
  termSchema,
  type TurmasDay,
  turmasQuerySchema,
  undoSchema,
  type VagasDayDetail,
  type VagasWeek,
  type WaitEntry,
  waitSchema,
  weekQuerySchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { Actor } from '../agenda/agenda.service.js';
import { CrecheService } from './creche.service.js';
import { CrecheDayService } from './creche-day.service.js';
import { CrechePacotesService } from './creche-pacotes.service.js';
import { CrechePetsService } from './creche-pets.service.js';
import { CrechePlantaService } from './creche-planta.service.js';
import { CrecheTurmasService } from './creche-turmas.service.js';
import { CrecheVagasService } from './creche-vagas.service.js';

@Controller('creche')
export class CrecheController {
  constructor(
    @Inject(CrecheService) private readonly creche: CrecheService,
    @Inject(CrecheVagasService) private readonly vagas: CrecheVagasService,
    @Inject(CrechePetsService) private readonly pets: CrechePetsService,
    @Inject(CrechePacotesService) private readonly pacotes: CrechePacotesService,
    @Inject(CrecheDayService) private readonly day: CrecheDayService,
    @Inject(CrecheTurmasService) private readonly turmasService: CrecheTurmasService,
    @Inject(CrechePlantaService) private readonly plantaService: CrechePlantaService,
  ) {}

  /** Cômodos da planta do dia (o modelo pronto até a creche configurar). */
  @Get('planta')
  planta(@CurrentPrincipal() p: Principal): Promise<PlantaConfig> {
    return this.plantaService.config(p.shopId);
  }

  /** A creche troca os cômodos: dono e gerente. */
  @Put('planta')
  @RequiresPermission('manageShop')
  savePlanta(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(plantaConfigSchema)) body: z.output<typeof plantaConfigSchema>,
  ): Promise<PlantaConfig> {
    return this.plantaService.save(p.shopId, body);
  }

  /** Volta ao modelo pronto. */
  @Delete('planta')
  @RequiresPermission('manageShop')
  resetPlanta(@CurrentPrincipal() p: Principal): Promise<PlantaConfig> {
    return this.plantaService.reset(p.shopId);
  }

  /** Move o pet de cômodo tocando nele e no destino (roomKey null = volta ao padrão da turma). */
  @Patch('visitas/:id/comodo')
  moveRoom(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(moveRoomSchema)) body: z.output<typeof moveRoomSchema>,
  ): Promise<MoveRoomResult> {
    return this.plantaService.move(p.shopId, id, body.roomKey);
  }

  /** Painel do dono: hoje, próximos 7 dias e o que falta resolver. */
  @Get('painel')
  painel(@CurrentPrincipal() p: Principal): Promise<CrechePainel> {
    return this.creche.painel(p.shopId);
  }

  /** "Hoje na creche": quem chega, quem está, vagas e alerta de vacina. */
  @Get('hoje')
  hoje(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(hojeQuerySchema)) query: z.output<typeof hojeQuerySchema>,
  ): Promise<Hoje> {
    return this.day.hoje(p.shopId, query.dia);
  }

  /** Lugares do dia por turma e hotel (Agenda e quadro Hoje). */
  @Get('turmas')
  turmas(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(turmasQuerySchema)) query: z.output<typeof turmasQuerySchema>,
  ): Promise<TurmasDay> {
    return this.turmasService.day(p.shopId, query.day);
  }

  /** Corrige o peso e a turma (porte) do pet na própria tela. */
  @Patch('pets/:id/porte')
  setSize(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(petSizeSchema)) body: z.output<typeof petSizeSchema>,
  ): Promise<PetSizeResult> {
    return this.turmasService.setSize(p.shopId, id, body);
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
    @Query(new ZodValidationPipe(entryPrepQuerySchema)) query: z.output<typeof entryPrepQuerySchema>,
  ): Promise<EntryPrep> {
    return this.day.entryPrep(p.shopId, petId, query.appointmentId);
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

  /** Pronto para sair (PET-119). */
  @Post('pronto')
  ready(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(readySchema)) body: z.output<typeof readySchema>,
  ): Promise<ExitResult> {
    return this.day.ready(p.shopId, body);
  }

  /** Desfaz entrada, pronto ou saída (um passo por vez, do último para o primeiro). */
  @Post('desfazer')
  undo(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(undoSchema)) body: z.output<typeof undoSchema>,
  ): Promise<ExitResult> {
    return this.day.undo(p.shopId, body.appointmentId, body.step);
  }

  /** Data do termo assinado na ficha do pet. */
  @Post('termo/:petId')
  term(
    @CurrentPrincipal() p: Principal,
    @Param('petId', ParseUUIDPipe) petId: string,
    @Body(new ZodValidationPipe(termSchema)) body: z.output<typeof termSchema>,
  ): Promise<TermResult> {
    return this.day.setTerm(p.shopId, petId, body.signedOn);
  }

  /* ---------- Agenda de vagas ---------- */

  @Get('vagas')
  week(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(weekQuerySchema)) query: z.output<typeof weekQuerySchema>,
  ): Promise<VagasWeek> {
    return this.vagas.week(p.shopId, query.from, actor(p));
  }

  @Get('vagas/dia/:day')
  vagasDay(@CurrentPrincipal() p: Principal, @Param('day') day: string): Promise<VagasDayDetail> {
    return this.vagas.detail(p.shopId, dayParam(day));
  }

  @Get('vagas/pet/:petId')
  vagasPet(
    @CurrentPrincipal() p: Principal,
    @Param('petId', ParseUUIDPipe) petId: string,
    @Query(new ZodValidationPipe(reservePetQuerySchema))
    query: z.output<typeof reservePetQuerySchema>,
  ): Promise<ReservePet> {
    return this.vagas.petInfo(p.shopId, petId, query.day, query.appointmentId, actor(p));
  }

  @Post('vagas/reservar')
  reserve(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(reserveSchema)) body: z.output<typeof reserveSchema>,
  ): Promise<ReserveResult> {
    return this.vagas.reserve(p.shopId, body, actor(p));
  }

  @Post('vagas/liberar')
  release(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(releaseSchema)) body: z.output<typeof releaseSchema>,
  ): Promise<ReleaseResult> {
    return this.vagas.release(p.shopId, body, p.userId);
  }

  @Post('vagas/dia/fechar')
  @RequiresPermission('manageShop')
  closeDay(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(closeDaySchema)) body: z.output<typeof closeDaySchema>,
  ): Promise<CloseDayResult> {
    return this.vagas.closeDay(p.shopId, body, p.userId);
  }

  @Post('vagas/dia/:day/reabrir')
  @HttpCode(200)
  @RequiresPermission('manageShop')
  reopenDay(@CurrentPrincipal() p: Principal, @Param('day') day: string): Promise<ReopenDayResult> {
    return this.vagas.reopenDay(p.shopId, dayParam(day));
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
    @Body(new ZodValidationPipe(promoteSchema)) body: z.output<typeof promoteSchema>,
  ): Promise<ReserveResult> {
    return this.vagas.promote(p.shopId, id, body, actor(p));
  }

  /* ---------- Pets e tutores, ficha e pacotes ---------- */

  @Get('pets')
  petList(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(petsQuerySchema)) query: z.output<typeof petsQuerySchema>,
  ): Promise<PetList> {
    return this.pets.list(p.shopId, query);
  }

  @Get('pets/:id')
  petFicha(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PetFicha> {
    return this.pets.ficha(p.shopId, id);
  }

  /** Corrige nome, raça, espécie e porte do pet e nome e telefone do tutor; o resto não muda (PET-246). */
  @Patch('pets/:id')
  editPet(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(petEditSchema)) body: z.output<typeof petEditSchema>,
  ): Promise<PetFicha> {
    return this.pets.edit(p.shopId, id, body);
  }

  /** Troca o endereço de busca do pet (PET-193): vazio volta a herdar o do tutor. */
  @Patch('pets/:id/endereco')
  setPickup(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(petPickupSchema)) body: z.output<typeof petPickupSchema>,
  ): Promise<PetFicha> {
    return this.pets.setPickup(p.shopId, id, body);
  }

  @Post('pets/:id/autorizados')
  addAuthorized(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(authorizedSchema)) body: z.output<typeof authorizedSchema>,
  ): Promise<PetFicha> {
    return this.pets.addAuthorized(p.shopId, id, body);
  }

  @Delete('pets/:id/autorizados/:personId')
  @HttpCode(200)
  removeAuthorized(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('personId', ParseUUIDPipe) personId: string,
  ): Promise<PetFicha> {
    return this.pets.removeAuthorized(p.shopId, id, personId);
  }

  @Get('pacotes')
  pacoteView(@CurrentPrincipal() p: Principal): Promise<Pacotes> {
    return this.pacotes.view(p.shopId);
  }

  @Post('pacotes/vender')
  sellPackage(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(sellPackageSchema)) body: z.output<typeof sellPackageSchema>,
  ): Promise<SellPackageResult> {
    return this.pacotes.sell(p.shopId, body);
  }
}

/** Quem pode encaixar acima do limite: a mesma permissão da Agenda. */
const actor = (p: Principal): Actor => ({ id: p.userId, allow: can(p.role, 'overbook') });

/** Dia na URL: AAAA-MM-DD ou 400. */
function dayParam(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BadRequestException('Dia inválido');
  return day;
}

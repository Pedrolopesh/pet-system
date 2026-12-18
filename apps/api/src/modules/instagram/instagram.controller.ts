import {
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
} from '@nestjs/common';
import {
  type InstagramActionResult,
  type InstagramConnectInput,
  instagramConnectInputSchema,
  type InstagramConnectResult,
  type InstagramMark,
  instagramMarkSchema,
  type InstagramSettings,
  type InstagramSettingsInput,
  instagramSettingsInputSchema,
  type InstagramStatus,
} from '@petsystem/contracts';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { InstagramService } from './instagram.service.js';

/**
 * Instagram da creche (PET-13).
 *
 * - GET /status: estado da conexão, a fila "para marcar" e o alerta de itens parados há 2h.
 * - GET e PATCH /settings: a conexão e o intervalo de busca da creche.
 * - POST /connect e DELETE /connection: só o dono (permissão connectInstagram, conferida pela API).
 *   Os demais papéis veem a tela em modo somente leitura; no PET-22 a gerente pode ser liberada.
 * - POST /queue/:id/mark: qualquer um da equipe marca o pet (o post nasce no diário).
 * - DELETE /queue/:id: só a dona descarta (descartar um item marcado tira o post do diário).
 *
 * O token da conexão fica só no banco da API; nenhuma rota o devolve.
 */
@Controller('instagram')
export class InstagramController {
  constructor(@Inject(InstagramService) private readonly instagram: InstagramService) {}

  @Get('status')
  status(@CurrentPrincipal() p: Principal): Promise<InstagramStatus> {
    return this.instagram.status(p);
  }

  @Get('settings')
  settings(@CurrentPrincipal() p: Principal): Promise<InstagramSettings> {
    return this.instagram.settings(p);
  }

  /** A dona ajusta o intervalo de busca da creche (em minutos). */
  @Patch('settings')
  @RequiresPermission('connectInstagram')
  updateSettings(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(instagramSettingsInputSchema)) body: InstagramSettingsInput,
  ): Promise<InstagramSettings> {
    return this.instagram.updateSettings(p, body);
  }

  /** Conectar a conta Business (login oficial da Meta, PET-18). Só o dono. */
  @Post('connect')
  @RequiresPermission('connectInstagram')
  @HttpCode(200)
  connect(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(instagramConnectInputSchema)) body: InstagramConnectInput,
  ): Promise<InstagramConnectResult> {
    void body; // O código de autorização da Meta (PET-18) ainda não é usado.
    return this.instagram.connect(p);
  }

  /** Desconectar: a busca para e o token é invalidado. Nada é apagado. Só o dono. */
  @Delete('connection')
  @RequiresPermission('connectInstagram')
  @HttpCode(200)
  disconnect(@CurrentPrincipal() p: Principal): Promise<InstagramActionResult> {
    return this.instagram.disconnect(p);
  }

  /** Marcar um pet no item da fila: nasce o post no diário (origin instagram). */
  @Post('queue/:id/mark')
  @HttpCode(200)
  mark(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(instagramMarkSchema)) body: InstagramMark,
  ): Promise<InstagramActionResult> {
    return this.instagram.mark(p, id, body);
  }

  /** Descartar um item da fila sem marcar: ele nunca chega ao tutor. Só a dona. */
  @Delete('queue/:id')
  @RequiresPermission('connectInstagram')
  @HttpCode(200)
  dismiss(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InstagramActionResult> {
    return this.instagram.dismiss(p, id);
  }
}
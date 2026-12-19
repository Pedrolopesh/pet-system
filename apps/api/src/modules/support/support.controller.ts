import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type SupportConversation,
  supportReplySchema,
  type SupportThread,
  type TutorConversation,
  tutorSupportMessageSchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { type TutorClaims } from '../portal/tutor-auth.service.js';
import { CurrentSupportTutor, SupportTutorGuard } from './support.guard.js';
import { SupportService } from './support.service.js';

/**
 * A aba "Fale com a creche" no portal do tutor: aberta a qualquer tutor logado (mesmo com
 * agendamento online desligado) e sempre presa à loja do token.
 */
@Public()
@Controller('tutor/support')
@UseGuards(SupportTutorGuard)
export class TutorSupportController {
  constructor(@Inject(SupportService) private readonly support: SupportService) {}

  /** A conversa do tutor: o histórico completo da aba. */
  @Get()
  thread(@CurrentSupportTutor() t: TutorClaims): Promise<TutorConversation> {
    return this.support.tutorThread(t);
  }

  /** Manda uma mensagem: o agente responde o que lê do cadastro; o resto vai com acuse para a fila. */
  @Post('messages')
  @HttpCode(200)
  send(
    @CurrentSupportTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(tutorSupportMessageSchema)) body: z.infer<typeof tutorSupportMessageSchema>,
  ): Promise<TutorConversation> {
    return this.support.tutorSend(t, body);
  }
}

/**
 * O atendimento no painel da creche: dono e gerente leem e respondem (manageShop, o mesmo padrão
 * do PET-6 e do PET-8); atendente recebe 403.
 */
@Controller('support')
@RequiresPermission('manageShop')
export class SupportPanelController {
  constructor(@Inject(SupportService) private readonly support: SupportService) {}

  @Get('conversations')
  list(@CurrentPrincipal() p: Principal): Promise<SupportConversation[]> {
    return this.support.list(p.shopId);
  }

  @Get('conversations/:id')
  thread(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<SupportThread> {
    return this.support.thread(p.shopId, id);
  }

  @Post('conversations/:id/reply')
  @HttpCode(200)
  reply(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(supportReplySchema)) body: z.infer<typeof supportReplySchema>,
  ): Promise<SupportThread> {
    return this.support.reply(p.shopId, id, body);
  }
}


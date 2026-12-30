import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ERROR_CODES,
  type PushKey,
  pushSubscribeSchema,
  type PushSubscriptionView,
  pushUnsubscribeSchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { ENV, type Env } from '../../config/env.js';
import { PortalModule } from '../portal/portal.module.js';
import { CurrentTutor, TutorGuard } from '../portal/tutor.guard.js';
import type { TutorClaims } from '../portal/tutor-auth.service.js';
import { PushSubscriptionsService } from './push-subscriptions.service.js';

const needClient = (t: TutorClaims): string => {
  if (!t.clientId)
    throw new AppError(409, ERROR_CODES.VALIDATION_ERROR, 'Complete o cadastro antes de continuar');
  return t.clientId;
};

/**
 * Inscrição de push do tutor (PET-206): chave pública, inscrever, listar e cancelar por endpoint.
 * O envio dos avisos é do PET-197.
 */
@Public()
@UseGuards(TutorGuard)
@Controller('tutor/push')
export class TutorPushController {
  constructor(
    @Inject(PushSubscriptionsService) private readonly subscriptions: PushSubscriptionsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Chave pública VAPID; 503 até a chave ser configurada no servidor. */
  @Get('chave')
  key(): PushKey {
    if (!this.env.VAPID_PUBLIC_KEY)
      throw new AppError(503, ERROR_CODES.PUSH_UNAVAILABLE, 'Push desligado nesta instalação');
    return { publicKey: this.env.VAPID_PUBLIC_KEY };
  }

  @Post('inscricoes')
  @HttpCode(200)
  subscribe(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(pushSubscribeSchema)) body: z.output<typeof pushSubscribeSchema>,
  ): Promise<PushSubscriptionView> {
    return this.subscriptions.subscribe(t.shopId, needClient(t), body);
  }

  @Get('inscricoes')
  list(@CurrentTutor() t: TutorClaims): Promise<PushSubscriptionView[]> {
    return this.subscriptions.list(t.shopId, needClient(t));
  }

  @Post('inscricoes/cancelar')
  @HttpCode(200)
  async unsubscribe(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(pushUnsubscribeSchema)) body: z.output<typeof pushUnsubscribeSchema>,
  ): Promise<{ ok: true }> {
    await this.subscriptions.unsubscribe(t.shopId, needClient(t), body.endpoint);
    return { ok: true };
  }
}

@Module({
  imports: [PortalModule],
  controllers: [TutorPushController],
  providers: [PushSubscriptionsService, TutorGuard],
  exports: [PushSubscriptionsService],
})
export class PushModule {}

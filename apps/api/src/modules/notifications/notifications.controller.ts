import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ERROR_CODES,
  notificationChannelSchema,
  type NotificationItem,
  type NotificationList,
  type PushKey,
} from '@petsystem/contracts';
import { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { ENV, type Env } from '../../config/env.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationOutboxService } from './outbox.service.js';
import { NotificationPushService } from './push.service.js';

const listQuerySchema = z.object({ channel: notificationChannelSchema.optional() });

/**
 * Central de notificações da creche: dono e gerente veem e marcam o que espera resposta
 * (permissão manageShop). A inscrição de push do tutor é do card do PWA; aqui só sai a chave
 * pública.
 */
@Controller('notifications')
@RequiresPermission('manageShop')
export class NotificationsController {
  constructor(
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  list(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>,
  ): Promise<NotificationList> {
    return this.notifications.list(p.shopId, query.channel);
  }

  @Post(':id/answer')
  @HttpCode(200)
  mark(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationItem> {
    return this.notifications.markAnswered(p.shopId, id);
  }

  @Get('push-key')
  pushKey(): PushKey {
    if (!this.env.VAPID_PUBLIC_KEY)
      throw new AppError(503, ERROR_CODES.PUSH_UNAVAILABLE, 'Push desligado nesta instalação');
    return { publicKey: this.env.VAPID_PUBLIC_KEY };
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationOutboxService, NotificationPushService],
  exports: [NotificationsService, NotificationOutboxService, NotificationPushService],
})
export class NotificationsModule {}
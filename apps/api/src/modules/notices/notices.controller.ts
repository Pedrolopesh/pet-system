import { Body, Controller, Get, Inject, Injectable, Module, Post } from '@nestjs/common';
import { noticeInputSchema,type TutorNotice } from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsModule } from '../notifications/notifications.controller.js';
import { NotificationOutboxService } from '../notifications/outbox.service.js';

const toNotice = (n: {
  id: string;
  text: string;
  day: string | null;
  author: { name: string };
  sentAt: Date;
}): TutorNotice => ({
  id: n.id,
  text: n.text,
  day: n.day,
  author: n.author.name,
  sentAt: n.sentAt.toISOString(),
});

/**
 * Avisos que a loja manda aos tutores: ficam registrados, aparecem no portal do
 * tutor e vão por e-mail a todos os clientes com e-mail da loja.
 */
@Injectable()
export class NoticesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NotificationOutboxService) private readonly outbox: NotificationOutboxService,
  ) {}

  async list(shopId: string): Promise<TutorNotice[]> {
    const rows = await this.prisma.shopNotice.findMany({
      where: { shopId },
      orderBy: { sentAt: 'desc' },
      take: 50,
      select: { id: true, text: true, day: true, sentAt: true, author: { select: { name: true } } },
    });
    return rows.map(toNotice);
  }

  /** Cria e envia o aviso numa só rota: registrar sem enviar não existe no card. */
  async send(p: Principal, input: z.infer<typeof noticeInputSchema>): Promise<TutorNotice> {
    const shop = await this.prisma.shop.findUniqueOrThrow({
      where: { id: p.shopId },
      select: { name: true },
    });
    const day = input.day ?? null;
    const notice = await this.prisma.shopNotice.create({
      data: { shopId: p.shopId, text: input.text, day, authorId: p.userId, sentAt: new Date() },
      select: { id: true, text: true, day: true, sentAt: true, author: { select: { name: true } } },
    });

    // Todos os clientes cadastrados da loja com e-mail recebem, sem filtro por reserva.
    const clients = await this.prisma.client.findMany({
      where: { shopId: p.shopId, email: { not: '' } },
      select: { name: true, email: true },
      distinct: ['email'],
    });
    // Sai pelo outbox: e-mail que falhar fica lá para reenvio (até 3 tentativas), nunca na central.
    for (const c of clients) {
      void this.outbox
        .send(p.shopId, {
          to: c.email,
          subject: `Aviso de ${shop.name}`,
          text:
            `Olá, ${c.name}!\n\n${input.text}\n\n` +
            (day ? `Este aviso vale para o dia ${day}.\n\n` : '') +
            `Veja os avisos no portal da ${shop.name}.`,
        })
        .catch(() => undefined);
    }
    return toNotice(notice);
  }
}

@Controller('notices')
export class NoticesController {
  constructor(@Inject(NoticesService) private readonly notices: NoticesService) {}

  @Get()
  list(@CurrentPrincipal() p: Principal): Promise<TutorNotice[]> {
    return this.notices.list(p.shopId);
  }

  @Post()
  @RequiresPermission('manageShop')
  send(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(noticeInputSchema)) body: z.infer<typeof noticeInputSchema>,
  ): Promise<TutorNotice> {
    return this.notices.send(p, body);
  }
}

@Module({
  imports: [NotificationsModule],
  controllers: [NoticesController],
  providers: [NoticesService],
})
export class NoticesModule {}

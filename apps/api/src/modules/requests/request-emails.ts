import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RequestView } from '@petsystem/contracts';

import type { Mail } from '../../common/mailer.js';
import { portalUrl } from '../../common/portal-link.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationOutboxService } from '../notifications/outbox.service.js';

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** E-mail da mudança de situação do pedido; null quando a situação não avisa o tutor. */
export function requestMail(
  view: RequestView,
  to: { name: string; email: string },
  shopName: string,
  link: string | null,
): Mail | null {
  const when =
    view.startDay === view.endDay ? dm(view.startDay) : `${dm(view.startDay)} a ${dm(view.endDay)}`;
  const what = `${view.title} de ${view.petName} (${when})`;
  let subject: string;
  let body: string;
  if (view.status === 'confirmada') {
    subject = 'Pedido confirmado';
    body = `Seu pedido foi confirmado: ${what}.`;
  } else if (view.status === 'aguardando_tutor' && view.proposal) {
    subject = 'Mudança proposta no seu pedido';
    body = [
      `${shopName} propôs uma mudança no seu pedido: ${what}.`,
      view.proposal.changes.join('\n'),
      view.proposal.message,
      'Aceite ou recuse em Minhas reservas.',
    ]
      .filter(Boolean)
      .join('\n\n');
  } else if (view.status === 'recusada') {
    subject = 'Pedido recusado';
    body = [`Seu pedido foi recusado: ${what}.`, view.refuseReason].filter(Boolean).join('\n\n');
  } else {
    return null;
  }
  const where = link ? `Minhas reservas: ${link}` : `Veja em Minhas reservas no portal da ${shopName}.`;
  return {
    to: to.email,
    subject: `${subject} · ${shopName}`,
    text: `Olá, ${to.name}!\n\n${body}\n\n${where}`,
  };
}

/** Um e-mail por mudança de situação do pedido (PET-10), sempre pela fila de reenvio. */
@Injectable()
export class RequestEmails {
  private readonly logger = new Logger('AvisoDePedido');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NotificationOutboxService) private readonly outbox: NotificationOutboxService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Nunca lança: a resposta da creche já está gravada e não depende do e-mail. */
  async notify(shopId: string, clientId: string, view: RequestView): Promise<void> {
    try {
      const [client, shop] = await Promise.all([
        this.prisma.client.findFirst({
          where: { id: clientId, shopId },
          select: { name: true, email: true },
        }),
        this.prisma.shop.findUniqueOrThrow({
          where: { id: shopId },
          select: { name: true, slug: true },
        }),
      ]);
      if (!client?.email) return;
      const link = portalUrl(this.env, shop.slug, '/portal/reservas/', { v: 'minhas' });
      const mail = requestMail(view, client, shop.name, link);
      // Sem esperar o provedor: a falha vai para o outbox.
      if (mail) void this.outbox.send(shopId, mail);
    } catch {
      this.logger.warn('Falha ao preparar o e-mail do pedido');
    }
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { Clock } from '../../common/clock.js';
import { type Mail, Mailer } from '../../common/mailer.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Total de tentativas de envio (a primeira + reenvios): na 4ª não tenta mais. */
export const OUTBOX_MAX_ATTEMPTS = 3;

/**
 * Outbox de e-mail que a creche mandou e falhou (inclusive o código de login do tutor):
 * a mensagem fica salva só para reenvio, com no máximo 3 tentativas; depois fica com status
 * de falha. O log nunca leva dado pessoal (nem destinatário, nem corpo). Falhas de envio nunca
 * viram item da central.
 */
@Injectable()
export class NotificationOutboxService {
  private readonly logger = new Logger('Outbox');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Mailer) private readonly mailer: Mailer,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * Envia pelo provedor; se falhar, grava no outbox para reenvio. Nunca lança: a resposta de
   * quem pediu não depende do provedor.
   */
  async send(shopId: string, message: Mail): Promise<void> {
    try {
      await this.mailer.send(message);
      return;
    } catch {
      this.logger.warn('Falha ao enviar e-mail; o envio ficou no outbox para reenvio');
    }
    try {
      await this.prisma.notificationOutbox.create({
        data: {
          shopId,
          to: message.to,
          subject: message.subject.slice(0, 150),
          text: message.text.slice(0, 4000),
          attempts: 1,
        },
      });
    } catch {
      this.logger.warn('Falha ao gravar e-mail no outbox');
    }
  }

  /** Reenvio das falhas pendentes: no máximo 3 tentativas no total; depois fica "falhou". */
  @Cron('*/5 * * * *')
  async retryPending(): Promise<void> {
    const due = await this.prisma.notificationOutbox.findMany({
      where: { status: 'pendente', attempts: { lt: OUTBOX_MAX_ATTEMPTS } },
      take: 50,
    });
    for (const row of due) {
      try {
        await this.mailer.send({ to: row.to, subject: row.subject, text: row.text });
        await this.prisma.notificationOutbox.update({
          where: { id: row.id },
          data: { status: 'enviado', sentAt: this.clock.now() },
        });
      } catch {
        const attempts = row.attempts + 1;
        await this.prisma.notificationOutbox.update({
          where: { id: row.id },
          data: { attempts, ...(attempts >= OUTBOX_MAX_ATTEMPTS ? { status: 'falhou' } : {}) },
        });
        this.logger.warn(
          `Falha no reenvio de e-mail (tentativa ${attempts} de ${OUTBOX_MAX_ATTEMPTS})`,
        );
      }
    }
  }
}
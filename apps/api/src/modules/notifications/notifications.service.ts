import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  ERROR_CODES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  NOTIFICATION_TABS,
  type NotificationChannel,
  type NotificationItem,
  type NotificationList,
  readyPostSchema,
  responseSentSchema,
  tutorEmailReceivedSchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Retenção da central: 90 dias como teto (itens, eventos e outbox). */
export const RETENTION_DAYS = 90;

const SELECT = {
  id: true,
  channel: true,
  status: true,
  subject: true,
  fromEmail: true,
  clientId: true,
  createdAt: true,
  resolvedAt: true,
} satisfies Prisma.NotificationItemSelect;

type Row = Prisma.NotificationItemGetPayload<{ select: typeof SELECT }>;
const toItem = (i: Row): NotificationItem => ({
  id: i.id,
  channel: i.channel,
  status: i.status,
  subject: i.subject,
  fromEmail: i.fromEmail,
  clientId: i.clientId,
  createdAt: i.createdAt.toISOString(),
  resolvedAt: i.resolvedAt?.toISOString() ?? null,
});

/** Chamada inválida ao serviço (PET-14b e demais cards): mesmo formato do ZodValidationPipe. */
const invalidPayload = (error: z.ZodError): AppError =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Dados inválidos', {
    issues: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });

/**
 * Central de notificações da creche (PET-15): os itens que esperam resposta do dono e do
 * gerente, o catálogo de eventos nomeados e a limpeza de 90 dias.
 *
 * O serviço é injetado dentro do processo do API pelos outros cards (o PET-14b cria itens de
 * e-mail recebido; o portal e o e-mail emitem "resposta enviada"). Não há rota interna nem token.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Central');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /**
   * Evento "e-mail recebido de tutor": cria o item pendente na aba de e-mails.
   * Nunca guarda corpo de e-mail — só assunto e remetente.
   */
  async recordTutorEmail(payload: unknown): Promise<NotificationItem> {
    const parsed = tutorEmailReceivedSchema.safeParse(payload);
    if (!parsed.success) throw invalidPayload(parsed.error);
    const data = parsed.data;
    const item = await this.prisma.notificationItem.create({
      data: {
        shopId: data.shopId,
        channel: 'email',
        clientId: data.clientId ?? null,
        fromEmail: data.from,
        subject: data.subject,
        createdAt: new Date(data.receivedAt),
      },
      select: SELECT,
    });
    await this.prisma.notificationEvent.create({
      data: {
        shopId: data.shopId,
        name: NOTIFICATION_EVENTS.TUTOR_EMAIL_RECEIVED,
        itemId: item.id,
        createdAt: new Date(data.receivedAt),
      },
    });
    return toItem(item);
  }

  /**
   * Chamada do PET-16: o post agendado chegou na hora e virou "pronto para publicar". O item
   * fica na aba do Instagram (a que espera aprovação da Meta) para a creche exportar.
   */
  async recordReadyPost(payload: unknown): Promise<NotificationItem> {
    const parsed = readyPostSchema.safeParse(payload);
    if (!parsed.success) throw invalidPayload(parsed.error);
    const data = parsed.data;
    const item = await this.prisma.notificationItem.create({
      data: {
        shopId: data.shopId,
        channel: 'instagram',
        subject: `Post pronto para publicar: ${data.headline}`.slice(0, 120),
        createdAt: new Date(data.readyAt),
      },
      select: SELECT,
    });
    await this.prisma.notificationEvent.create({
      data: {
        shopId: data.shopId,
        name: NOTIFICATION_EVENTS.READY_POST,
        itemId: item.id,
        createdAt: new Date(data.readyAt),
      },
    });
    return toItem(item);
  }

  /**
   * Evento "resposta enviada" (emitido pelo portal e pelo e-mail): tira da pendência os
   * itens pendentes do canal para o cliente, sem marcação manual.
   */
  async emitResponseSent(payload: unknown): Promise<number> {
    const parsed = responseSentSchema.safeParse(payload);
    if (!parsed.success) throw invalidPayload(parsed.error);
    const data = parsed.data;
    const now = this.clock.now();
    const { count } = await this.prisma.notificationItem.updateMany({
      where: {
        shopId: data.shopId,
        channel: data.channel,
        clientId: data.clientId,
        status: 'pendente',
      },
      data: { status: 'respondida', resolvedAt: now },
    });
    await this.prisma.notificationEvent.create({
      data: { shopId: data.shopId, name: NOTIFICATION_EVENTS.RESPONSE_SENT, createdAt: now },
    });
    return count;
  }

  /** Lista as pendências da loja com as três abas (contagem e selos). */
  async list(shopId: string, channel?: NotificationChannel): Promise<NotificationList> {
    const items = await this.prisma.notificationItem.findMany({
      where: { shopId, status: 'pendente', ...(channel ? { channel } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: SELECT,
    });
    const grouped = await this.prisma.notificationItem.groupBy({
      by: ['channel'],
      where: { shopId, status: 'pendente' },
      _count: true,
    });
    const pending = new Map(grouped.map((g) => [g.channel, g._count]));
    return {
      items: items.map(toItem),
      tabs: NOTIFICATION_CHANNELS.map((c) => ({
        channel: c,
        label: NOTIFICATION_TABS[c].label,
        badge: NOTIFICATION_TABS[c].badge ?? null,
        pending: pending.get(c) ?? 0,
      })),
    };
  }

  /** Marcação manual (dono ou gerente): tira o item da pendência. */
  async markAnswered(shopId: string, id: string): Promise<NotificationItem> {
    const exists = await this.prisma.notificationItem.findFirst({
      where: { id, shopId },
      select: { id: true },
    });
    if (!exists) throw notFound('Item da central');
    await this.prisma.notificationItem.updateMany({
      where: { id, shopId, status: 'pendente' },
      data: { status: 'respondida', resolvedAt: this.clock.now() },
    });
    const row = await this.prisma.notificationItem.findFirstOrThrow({
      where: { id, shopId },
      select: SELECT,
    });
    return toItem(row);
  }

  /** Retenção de 90 dias: itens, eventos e outbox mais velhos que o teto saem do banco. */
  @Cron('30 4 * * *', { timeZone: 'America/Sao_Paulo' })
  async purgeOlderThan(days: number = RETENTION_DAYS): Promise<number> {
    const cutoff = new Date(this.clock.now().getTime() - days * 86_400_000);
    const { count } = await this.prisma.notificationItem.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    await this.prisma.notificationEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
    await this.prisma.notificationOutbox.deleteMany({ where: { createdAt: { lt: cutoff } } });
    if (count > 0) this.logger.log(`Itens da central com mais de ${days} dias removidos: ${count}`);
    return count;
  }
}
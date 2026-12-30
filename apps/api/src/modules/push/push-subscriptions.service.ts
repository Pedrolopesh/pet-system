import { Inject, Injectable } from '@nestjs/common';
import type {
  PushSubscribeInput,
  PushSubscriptionView,
} from '@petsystem/contracts';

import { PrismaService } from '../../prisma/prisma.service.js';

type Row = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expirationTime: bigint | null;
  createdAt: Date;
  updatedAt: Date;
};

const toView = (row: Row): PushSubscriptionView => ({
  id: row.id,
  endpoint: row.endpoint,
  p256dh: row.p256dh,
  auth: row.auth,
  expirationTime: row.expirationTime === null ? null : Number(row.expirationTime),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * Inscrições de push do tutor (PET-206). Só guarda e lê: o envio é do PET-197. Toda consulta
 * leva loja e tutor, então um tutor nunca vê nem apaga a inscrição de outro.
 */
@Injectable()
export class PushSubscriptionsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Guarda a inscrição; a mesma loja + tutor + endpoint atualiza chaves e expiração. */
  async subscribe(
    shopId: string,
    clientId: string,
    input: PushSubscribeInput,
  ): Promise<PushSubscriptionView> {
    const data = {
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      expirationTime: input.expirationTime ?? null,
    };
    const row = await this.prisma.pushSubscription.upsert({
      where: { shopId_clientId_endpoint: { shopId, clientId, endpoint: input.endpoint } },
      create: { shopId, clientId, endpoint: input.endpoint, ...data },
      update: data,
    });
    return toView(row);
  }

  async list(shopId: string, clientId: string): Promise<PushSubscriptionView[]> {
    const rows = await this.prisma.pushSubscription.findMany({
      where: { shopId, clientId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toView);
  }

  /** Cancela por endpoint; repetir não dá erro. */
  async unsubscribe(shopId: string, clientId: string, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { shopId, clientId, endpoint } });
  }
}

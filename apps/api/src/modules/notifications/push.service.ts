import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';

import { ENV, type Env } from '../../config/env.js';

/** Inscrição de push como chega do app do tutor (a inscrição em si é do card do PWA). */
export type PushSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/**
 * Push do PWA com web-push. A chave pública VAPID vai no env e a privada vem do cofre de
 * segredos (OpenBao). Sem as duas, o push fica desligado com um aviso no log: a central
 * segue por e-mail. A API só serve a chave pública e envia; a inscrição é do card do PWA.
 */
@Injectable()
export class NotificationPushService implements OnModuleInit {
  private readonly logger = new Logger('Push');

  constructor(@Inject(ENV) private readonly env: Env) {}

  /** Ligado só com as duas chaves. */
  get enabled(): boolean {
    return Boolean(this.env.VAPID_PUBLIC_KEY && this.env.VAPID_PRIVATE_KEY);
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.warn('VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY ausentes: push do app do tutor desligado');
      return;
    }
    webpush.setVapidDetails(
      this.vapidSubject(),
      this.env.VAPID_PUBLIC_KEY as string,
      this.env.VAPID_PRIVATE_KEY as string,
    );
  }

  /** Identidade VAPID: o e-mail do remetente dos e-mails transacionais. */
  private vapidSubject(): string {
    if (this.env.VAPID_SUBJECT) return this.env.VAPID_SUBJECT;
    const from = this.env.MAIL_FROM.match(/<([^>]+)>/)?.[1] ?? this.env.MAIL_FROM;
    return from.includes('@') ? `mailto:${from}` : 'mailto:no-reply@example.com';
  }

  /** Envia um push para uma inscrição. Com o push desligado, não faz nada (aviso já no log). */
  async send(subscription: PushSubscription, payload: string): Promise<void> {
    if (!this.enabled) return;
    await webpush.sendNotification(subscription, payload);
  }
}
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  DEFAULT_VACCINE_REMINDER,
  type DueVaccine,
  ERROR_CODES,
  type VaccineReminderInput,
  type VaccineReminderSettings,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { defined } from '../../common/defined.js';
import { portalUrl } from '../../common/portal-link.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ClinicService } from '../clinic/clinic.service.js';
import { NotificationOutboxService } from '../notifications/outbox.service.js';
import { addDays, vaccineMailText, vaccinesToSend } from './reminders.rules.js';

const SELECT = { enabled: true, daysBefore: true, repeatDays: true } as const;
/** O histórico guarda e-mail do tutor: fica só o bastante para a maior repetição (90 dias). */
const HISTORY_DAYS = 100;

type ShopJob = {
  shopId: string;
  daysBefore: number;
  repeatDays: number;
  shop: { name: string; slug: string | null };
};

/** Aviso de vacina por e-mail (PET-10). */
@Injectable()
export class VaccineRemindersService {
  private readonly logger = new Logger('AvisoDeVacina');

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ClinicService) private readonly clinic: ClinicService,
    @Inject(NotificationOutboxService) private readonly outbox: NotificationOutboxService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async get(shopId: string): Promise<VaccineReminderSettings> {
    const row = await this.prisma.vaccineReminderSettings.findUnique({
      where: { shopId },
      select: SELECT,
    });
    return row ?? { ...DEFAULT_VACCINE_REMINDER };
  }

  async update(
    shopId: string,
    isDemo: boolean,
    input: VaccineReminderInput,
  ): Promise<VaccineReminderSettings> {
    if (isDemo) {
      throw new AppError(
        403,
        ERROR_CODES.DEMO_READ_ONLY,
        'Na loja de demonstração isso fica desligado',
      );
    }
    const patch = defined(input);
    return this.prisma.vaccineReminderSettings.upsert({
      where: { shopId },
      create: { shopId, ...DEFAULT_VACCINE_REMINDER, ...patch },
      update: patch,
      select: SELECT,
    });
  }

  /**
   * De hora em hora no horário comercial: repetir é seguro (um e-mail por tutor por dia) e cobre
   * a API reiniciada ou o aviso ligado no meio do dia.
   */
  @Cron('0 9-18 * * *', { timeZone: 'America/Sao_Paulo' })
  async run(): Promise<number> {
    const today = localDay(this.clock.now(), this.env.SHOP_TIMEZONE);
    await this.prisma.vaccineReminderSend.deleteMany({
      where: { day: { lt: addDays(today, -HISTORY_DAYS) } },
    });
    const shops = await this.prisma.vaccineReminderSettings.findMany({
      where: { enabled: true, shop: { isDemo: false } },
      select: {
        shopId: true,
        daysBefore: true,
        repeatDays: true,
        shop: { select: { name: true, slug: true } },
      },
    });
    let sent = 0;
    for (const job of shops) {
      try {
        sent += await this.runShop(job, today);
      } catch {
        this.logger.warn(`Falha no aviso de vacina da loja ${job.shopId}`);
      }
    }
    return sent;
  }

  private async runShop(job: ShopJob, today: string): Promise<number> {
    const { shopId, repeatDays, shop } = job;
    const due = await this.clinic.due(shopId, job.daysBefore);
    if (!due.length) return 0;
    const clients = await this.prisma.client.findMany({
      where: { shopId, id: { in: due.map((v) => v.client.id) }, email: { not: '' } },
      select: { id: true, name: true, email: true },
    });
    const byClient = new Map(clients.map((c) => [c.id, c]));
    // O tutor é o e-mail: dois cadastros com o mesmo endereço recebem um e-mail só.
    const tutors = new Map<string, { name: string; to: string; due: DueVaccine[] }>();
    for (const v of due) {
      const client = byClient.get(v.client.id);
      if (!client) continue;
      const key = client.email.toLowerCase();
      const tutor = tutors.get(key) ?? { name: client.name, to: client.email, due: [] };
      tutor.due.push(v);
      tutors.set(key, tutor);
    }

    const history = await this.prisma.vaccineReminderSend.findMany({
      where: { shopId, day: { gt: addDays(today, -repeatDays) } },
      select: { email: true, day: true, vaccinationIds: true },
    });
    const link = portalUrl(this.env, shop.slug, '/portal/');
    let sent = 0;
    for (const [email, tutor] of tutors) {
      const mine = history.filter((h) => h.email === email);
      const list = vaccinesToSend(tutor.due, mine, today, repeatDays);
      if (!list.length) continue;
      // Reserva o dia antes de enviar: a chave única barra uma segunda execução ao mesmo tempo.
      const { count } = await this.prisma.vaccineReminderSend.createMany({
        data: [{ shopId, email, day: today, vaccinationIds: list.map((v) => v.id) }],
        skipDuplicates: true,
      });
      if (!count) continue;
      await this.outbox.send(shopId, {
        to: tutor.to,
        subject: `Vacinas para colocar em dia · ${shop.name}`,
        text: vaccineMailText(tutor.name, shop.name, list, link),
      });
      sent++;
    }
    return sent;
  }
}

import { randomBytes } from 'node:crypto';

import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { BusinessType } from '@petsystem/contracts';

import { Clock } from '../../common/clock.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { hashPassword } from '../auth/passwords.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';
import { startingCapacity } from '../rules/booking-rules.js';
import { DEMO_SEED_VERSION, SampleDataService } from './sample-data.service.js';

/** E-mail reservado da conta de demonstração (não dá para cadastrar nem logar com senha). */
export const DEMO_EMAIL = 'demo@petsystem.invalid';

/** Tipos da loja de demonstração (PET-212): sem clínica. Valem na criação, no reset e nos dados de exemplo. */
export const DEMO_TYPES: BusinessType[] = ['creche', 'hotel', 'petshop', 'banho'];

/**
 * Loja de demonstração pública. Qualquer pessoa entra sem senha e pode mexer à vontade: os dados
 * voltam ao estado de exemplo todo dia de madrugada.
 */
@Injectable()
export class DemoService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoService.name);
  private creating: Promise<string> | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SampleDataService) private readonly samples: SampleDataService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(PetPhotoService) private readonly photos: PetPhotoService,
  ) {}

  async ensureDemoUser(): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { email: DEMO_EMAIL },
      select: { id: true },
    });
    if (user) return user.id;
    // Várias pessoas entrando ao mesmo tempo na primeira vez: cria uma só.
    this.creating ??= this.createDemo().finally(() => (this.creating = null));
    return this.creating;
  }

  private async createDemo(): Promise<string> {
    // Senha aleatória descartada: ninguém entra na demo por senha, só pela rota pública.
    const passwordHash = await hashPassword(randomBytes(32).toString('base64url'));
    const shop = await this.prisma.shop.create({
      data: {
        name: 'Patas & Cia',
        isDemo: true,
        businessTypes: DEMO_TYPES,
        slug: 'patas-e-cia',
        bookingEnabled: true,
        ...startingCapacity(['creche']),
        users: { create: { name: 'Visitante', email: DEMO_EMAIL, passwordHash } },
      },
      include: { users: { select: { id: true } } },
    });
    await this.samples.fill(shop.id, this.clock.now(), DEMO_TYPES, undefined, { demoToday: true });
    return shop.users[0]!.id;
  }

  /** Apaga os dados da loja demo e gera de novo (as sessões abertas continuam valendo). */
  async reset(): Promise<void> {
    const shop = await this.prisma.shop.findFirst({
      where: { isDemo: true },
      select: { id: true },
    });
    if (!shop) return;
    // As fotos dos pets da demo saem do R2 junto com os pets.
    const photoKeys = (
      await this.prisma.pet.findMany({
        where: { client: { shopId: shop.id }, photoKey: { not: null } },
        select: { photoKey: true },
      })
    ).map((pet) => pet.photoKey);
    // PET-177: os arquivos do diário saem do R2 junto com os posts.
    const diaryKeys = (
      await this.prisma.diaryMedia.findMany({
        where: { post: { shopId: shop.id } },
        select: { objectKey: true },
      })
    ).map((media) => media.objectKey);
    // PET-235: as fotos dos atendimentos também (o banco apaga os atendimentos em cascata).
    const appointmentKeys = (
      await this.prisma.appointment.findMany({
        where: { shopId: shop.id, photoKey: { not: null } },
        select: { photoKey: true },
      })
    ).map((a) => a.photoKey);
    await this.prisma.$transaction([
      // PET-212: a demo que já existe em produção perde a clínica no primeiro reset.
      this.prisma.shop.update({ where: { id: shop.id }, data: { businessTypes: DEMO_TYPES } }),
      // PET-177: nada do que foi criado à mão na demo (diário, calendário, avisos, marketing,
      // exceções de vaga, convites e usuários extras) sobrevive à restauração das 4h.
      this.prisma.diaryPost.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.calendarItem.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.shopNotice.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.marketingPost.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.capacityException.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.invite.deleteMany({ where: { shopId: shop.id } }),
      // PET-214: códigos de login do tutor também não sobrevivem ao reset.
      this.prisma.tutorLoginCode.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.vaccination.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.medicalRecord.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.appointment.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.sale.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.stockMovement.deleteMany({ where: { shopId: shop.id } }),
      // Reserva fixa prende o serviço (sem cascata): precisa sair antes, senão o reset inteiro falha.
      this.prisma.fixedReservation.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.product.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.client.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.employee.deleteMany({ where: { shopId: shop.id } }),
      // Atendimento (PET-14): as conversas da demo somam junto com a restauração das 4h.
      this.prisma.supportMessage.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.supportConversation.deleteMany({ where: { shopId: shop.id } }),
      this.prisma.note.deleteMany({ where: { shopId: shop.id } }),
      // Só o Visitante fica: as sessões abertas dele continuam valendo.
      this.prisma.user.deleteMany({ where: { shopId: shop.id, email: { not: DEMO_EMAIL } } }),
    ]);
    await this.photos.discard([...photoKeys, ...diaryKeys, ...appointmentKeys]);
    await this.samples.fill(shop.id, this.clock.now(), DEMO_TYPES, undefined, { demoToday: true });
  }

  /**
   * PET-218: a demo fora do padrão (tipos errados, clínica, dado de QA) volta ao exemplo na subida
   * da API, sem esperar as 4h. Demo íntegra não é tocada. Erro só vai para o log.
   */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.DEMO_DAILY_RESET) return;
    try {
      if (!(await this.isOutOfPattern()) && !(await this.isSeedStale())) return;
      await this.reset();
      this.logger.log('Loja demo restaurada na subida (fora do padrão, de outro dia ou de outra versão da semente)');
    } catch (error) {
      this.logger.error(`Falha ao conferir a loja demo na subida: ${String(error)}`);
    }
  }

  /**
   * PET-224: a demo é de outro dia ou foi gerada por outra versão da semente (um deploy depois das
   * 4h deixaria a demo velha até o dia seguinte). Mesmo dia e mesma versão: false. Sem demo: false.
   */
  async isSeedStale(): Promise<boolean> {
    const shop = await this.prisma.shop.findFirst({
      where: { isDemo: true },
      select: { demoSeedVersion: true, demoSeededAt: true },
    });
    if (!shop) return false;
    if (shop.demoSeedVersion !== DEMO_SEED_VERSION || !shop.demoSeededAt) return true;
    const tz = this.env.SHOP_TIMEZONE;
    return localDay(shop.demoSeededAt, tz) !== localDay(this.clock.now(), tz);
  }

  /** Só lê a loja isDemo. Sem demo, devolve false (ela nasce no primeiro login). */
  async isOutOfPattern(): Promise<boolean> {
    const shop = await this.prisma.shop.findFirst({
      where: { isDemo: true },
      select: { id: true, businessTypes: true },
    });
    if (!shop) return false;
    const types = [...shop.businessTypes].sort().join(',');
    if (types !== [...DEMO_TYPES].sort().join(',')) return true;
    const shopId = shop.id;
    const qaName = [
      { name: { contains: 'QA', mode: 'insensitive' as const } },
      { name: { contains: 'Teste', mode: 'insensitive' as const } },
    ];
    const [clinicService, clinicStaff, qaPet, qaMessage] = await Promise.all([
      this.prisma.product.count({ where: { shopId, performerRole: 'veterinario' } }),
      this.prisma.employee.count({ where: { shopId, role: 'veterinario' } }),
      this.prisma.pet.count({ where: { client: { shopId }, OR: qaName } }),
      this.prisma.supportMessage.count({
        where: {
          shopId,
          OR: [
            { body: { contains: 'QA', mode: 'insensitive' } },
            { body: { startsWith: 'Sua resposta:' } },
            { conversation: { tutorEmail: { startsWith: 'qa', mode: 'insensitive' } } },
          ],
        },
      }),
    ]);
    return clinicService + clinicStaff + qaPet + qaMessage > 0;
  }

  @Cron('0 4 * * *', { timeZone: 'America/Sao_Paulo' })
  async dailyReset(): Promise<void> {
    if (!this.env.DEMO_DAILY_RESET) return;
    await this.reset();
    this.logger.log('Loja demo restaurada');
  }
}

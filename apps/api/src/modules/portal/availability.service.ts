import { Inject, Injectable } from '@nestjs/common';
import {
  BLOCKING_STATUSES,
  ERROR_CODES,
  type PublicService,
  type PublicShop,
  type PublicShopEntry,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma, Product, Shop } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Booking, Txs } from '../capacity/capacity.rules.js';
import { CapacityService } from '../capacity/capacity.service.js';
import { PackageBalanceService, weeklyLimitError } from '../packages/package-balance.service.js';
import { RulesService } from '../rules/rules.service.js';

/** De quanto em quanto tempo o portal oferece horários. */
export const SLOT_STEP_MINUTES = 30;

const minutesOf = (hhmm: string): number =>
  Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m: number): string =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const bookingDisabled = (): AppError =>
  new AppError(404, ERROR_CODES.BOOKING_DISABLED, 'Esta loja não está com agendamento online');

/**
 * Horários livres para o agendamento online e a reserva em si. As regras (funcionamento,
 * antecedência, janela de dias e conflito por profissional) ficam todas aqui, para a lista de
 * horários e a reserva nunca discordarem.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
  ) {}

  async shopBySlug(slug: string): Promise<Shop> {
    const shop = await this.prisma.shop.findUnique({ where: { slug: slug.toLowerCase() } });
    if (!shop || !shop.bookingEnabled) throw bookingDisabled();
    return shop;
  }

  /**
   * A loja pelo slug para o LOGIN do portal (código por e-mail), sem exigir agendamento online: a
   * aba "Fale com a creche" (PET-14) é aberta a qualquer tutor logado, mesmo com o agendamento
   * desligado. Loja que não existe responde 404 igual, sem revelar o que existe por trás.
   */
  async shopBySlugForLogin(slug: string): Promise<Shop> {
    const shop = await this.prisma.shop.findUnique({ where: { slug: slug.toLowerCase() } });
    if (!shop) throw bookingDisabled();
    return shop;
  }

  /** Marca para a entrada da loja: vale com o agendamento online desligado e não expõe serviços. */
  entry(shop: Shop): PublicShopEntry {
    return {
      name: shop.name,
      slug: shop.slug!,
      businessTypes: shop.businessTypes,
      logoUrl: shop.logoUrl,
      coverUrl: shop.coverUrl,
      brandColor: shop.brandColor,
      brandBarColor: shop.brandBarColor,
      brandAccentColor: shop.brandAccentColor,
    };
  }

  async publicShop(shop: Shop): Promise<PublicShop> {
    const services = await this.prisma.product.findMany({
      where: { shopId: shop.id, category: 'servico', active: true, onlineBooking: true },
      orderBy: { name: 'asc' },
    }).then((lista) => lista.filter((p) => shop.businessTypes.includes('banho') || !/banho|tosa/i.test(p.name)));
    return {
      name: shop.name,
      slug: shop.slug!,
      businessTypes: shop.businessTypes,
      opensAt: shop.opensAt,
      closesAt: shop.closesAt,
      bookingNoticeHours: shop.bookingNoticeHours,
      cancelNoticeHours: shop.cancelNoticeHours,
      bookingWindowDays: shop.bookingWindowDays,
      isDemo: shop.isDemo,
      logoUrl: shop.logoUrl,
      coverUrl: shop.coverUrl,
      brandColor: shop.brandColor,
      brandBarColor: shop.brandBarColor,
      brandAccentColor: shop.brandAccentColor,
      services: services.map((s): PublicService => ({
        id: s.id,
        name: s.name,
        price: s.price,
        durationMinutes: s.durationMinutes ?? 60,
      })),
    };
  }

  async onlineService(shopId: string, serviceId: string): Promise<Product> {
    const service = await this.prisma.product.findFirst({
      where: { id: serviceId, shopId, category: 'servico', active: true, onlineBooking: true },
    });
    if (!service)
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Serviço indisponível para agendamento online',
      );
    return service;
  }

  private performers(shopId: string, service: Product) {
    if (!service.performerRole) return Promise.resolve([]);
    return this.prisma.employee.findMany({
      where: { shopId, role: service.performerRole, active: true },
      orderBy: { name: 'asc' },
      select: { id: true },
    });
  }

  /** Horários livres (HH:MM no fuso da loja) para o serviço no dia. */
  async slots(shop: Shop, service: Product, day: string): Promise<string[]> {
    const tz = this.env.SHOP_TIMEZONE;
    const now = this.clock.now();
    const today = localDay(now, tz);
    const last = localDay(new Date(now.getTime() + shop.bookingWindowDays * 86_400_000), tz);
    if (day < today || day > last) return [];

    const duration = service.durationMinutes ?? 60;
    const dayStart = startOfLocalDay(new Date(`${day}T12:00:00Z`), tz);
    const earliest = now.getTime() + shop.bookingNoticeHours * 3_600_000;
    const open = minutesOf(shop.opensAt);
    const close = minutesOf(shop.closesAt);

    const people = await this.performers(shop.id, service);
    if (service.performerRole && people.length === 0) return [];
    const busy = people.length
      ? await this.prisma.appointment.findMany({
          where: {
            employeeId: { in: people.map((p) => p.id) },
            status: { in: BLOCKING_STATUSES },
            startsAt: { lt: new Date(dayStart.getTime() + 86_400_000) },
            endsAt: { gt: dayStart },
          },
          select: { employeeId: true, startsAt: true, endsAt: true },
        })
      : [];

    const out: string[] = [];
    for (let m = open; m + duration <= close; m += SLOT_STEP_MINUTES) {
      const start = dayStart.getTime() + m * 60_000;
      const end = start + duration * 60_000;
      if (start < earliest) continue;
      const free =
        people.length === 0 ||
        people.some(
          (p) =>
            !busy.some(
              (b) =>
                b.employeeId === p.id && b.startsAt.getTime() < end && b.endsAt.getTime() > start,
            ),
        );
      if (free) out.push(hhmm(m));
    }
    return out;
  }

  /**
   * Reserva o horário para o primeiro profissional livre. A trava por profissional (a mesma da
   * agenda) faz checagem e gravação acontecerem uma de cada vez; na mesma transação, a checagem
   * de vagas e lugares (PET-4).
   */
  async book(
    shop: Shop,
    service: Product,
    data: {
      clientId: string;
      petId: string;
      startsAt: Date;
      endsAt: Date;
      notes: string;
      withTransport: boolean;
      allowOverbook: boolean;
      single: boolean;
    },
  ): Promise<string> {
    const tz = this.env.SHOP_TIMEZONE;
    const day = localDay(data.startsAt, tz);
    const minute = Math.round(
      (data.startsAt.getTime() - startOfLocalDay(data.startsAt, tz).getTime()) / 60_000,
    );
    const available = await this.slots(shop, service, day);
    if (!available.includes(hhmm(minute))) {
      throw new AppError(
        409,
        ERROR_CODES.SLOT_TAKEN,
        'Esse horário não está mais disponível. Escolha outro.',
      );
    }
    const { endsAt } = data;
    const people = await this.performers(shop.id, service);
    const base: Omit<Prisma.AppointmentUncheckedCreateInput, 'employeeId'> = {
      shopId: shop.id,
      clientId: data.clientId,
      petId: data.petId,
      serviceId: service.id,
      startsAt: data.startsAt,
      endsAt,
      price: service.price,
      notes: data.notes,
      source: 'online',
      withTransport: data.withTransport,
    };
    const booking: Booking = {
      serviceId: service.id,
      petId: data.petId,
      serviceLine: service.serviceLine,
      occupiesSlot: service.occupiesSlot,
      withTransport: data.withTransport,
      startsAt: data.startsAt,
      endsAt,
    };
    if (data.withTransport) {
      const runs = await this.rules.vanDays(shop.id, day, day);
      if (!runs(day))
        throw new AppError(409, ERROR_CODES.TRANSPORT_FULL, 'Não há van nesse dia.');
    }
    const create = async (tx: Txs, employeeId: string | null) => {
      // Preço do transporte do serviço de transporte da loja, gravado na reserva.
      const transportPrice = data.withTransport ? await this.transportPrice(tx, shop.id) : null;
      await this.capacity.reserve(tx, shop.id, booking, {
        allow: data.allowOverbook,
        confirmed: false,
      });
      const planCoverage =
        service.occupiesSlot && service.serviceLine === 'creche'
          ? await this.packages.coverDay(tx, shop.id, data.petId, data.startsAt)
          : null;
      if (planCoverage === false && !data.single) throw weeklyLimitError();
      return (
        await tx.appointment.create({
          data: { ...base, employeeId, transportPrice, planCoverage },
        })
      ).id;
    };
    if (people.length === 0)
      return await this.prisma.$transaction((tx) => create(tx, null));

    for (const person of people) {
      const id = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${person.id}))`;
        const clash = await tx.appointment.findFirst({
          where: {
            employeeId: person.id,
            status: { in: BLOCKING_STATUSES },
            startsAt: { lt: endsAt },
            endsAt: { gt: data.startsAt },
          },
          select: { id: true },
        });
        if (clash) return null;
        return create(tx, person.id);
      });
      if (id) return id;
    }
    throw new AppError(
      409,
      ERROR_CODES.SLOT_TAKEN,
      'Esse horário acabou de ser ocupado. Escolha outro.',
    );
  }

  /** Preço do transporte (centavos) do serviço de transporte da loja; null se não tem. */
  private transportPrice(client: Prisma.TransactionClient | PrismaService, shopId: string): Promise<number | null> {
    return client.product
      .findFirst({
        where: { shopId, category: 'servico', active: true, serviceLine: 'transporte' },
        orderBy: { name: 'asc' },
        select: { price: true },
      })
      .then((s) => s?.price ?? null);
  }
}

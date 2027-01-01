import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ConfirmationAccess,
  DEFAULT_SHOP_RULES,
  ERROR_CODES,
  type ShopRules,
  type ShopRulesInput,
  type UserRole,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { defined } from '../../common/defined.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { dayOf, dbDay } from '../capacity/capacity.rules.js';
import {
  canConfirmReservations,
  isCrecheShop,
  maskToWeekdays,
  vanRunsOn,
  weekdaysToMask,
} from './booking-rules.js';

const SELECT = {
  daycareSlots: true,
  boardingSlots: true,
  vanSeats: true,
  overbookPercent: true,
  attendantCanConfirm: true,
  responseHours: true,
  vanWeekdays: true,
  closedWeekdays: true,
  overbookOnVagas: true,
  blockExpiredVaccine: true,
  puppyMaxMonths: true,
  smallMaxKg: true,
  mediumMaxKg: true,
  turmaSlotsFilhotes: true,
  turmaSlotsPequenos: true,
  turmaSlotsMedios: true,
  turmaSlotsGrandes: true,
} as const;

type Row = Omit<ShopRules, 'vanWeekdays' | 'closedWeekdays'> & {
  vanWeekdays: number | null;
  closedWeekdays: number;
};

const toRules = (row: Row): ShopRules => ({
  ...row,
  vanWeekdays: row.vanWeekdays === null ? null : maskToWeekdays(row.vanWeekdays),
  closedWeekdays: maskToWeekdays(row.closedWeekdays),
});

export type BookingRules = Pick<
  ShopRules,
  'attendantCanConfirm' | 'responseHours' | 'vanWeekdays' | 'closedWeekdays'
> & { isCreche: boolean };

/**
 * Regras da creche por loja (PET-41). Sem linha salva valem os padrões do contrato.
 * PET-4, PET-30 e PET-31 leem os números por aqui.
 */
@Injectable()
export class RulesService {
  private readonly log = new Logger(RulesService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(shopId: string): Promise<ShopRules> {
    const [row, shop] = await Promise.all([
      this.prisma.shopRules.findUnique({ where: { shopId }, select: SELECT }),
      this.prisma.shop.findUnique({ where: { id: shopId }, select: { daycareCapacity: true } }),
    ]);
    const rules = row ? toRules(row) : { ...DEFAULT_SHOP_RULES };
    // O limite que vale é o da Agenda (vagas por dia); Regras da creche mostra o mesmo número.
    return shop?.daycareCapacity != null ? { ...rules, daycareSlots: shop.daycareCapacity } : rules;
  }

  /** Para a checagem de vagas: se a leitura falhar, usa os padrões para não travar o dia. */
  async forCheck(shopId: string): Promise<ShopRules> {
    try {
      return await this.get(shopId);
    } catch (error) {
      this.log.warn(`regras da loja ${shopId} indisponíveis, usando os padrões: ${String(error)}`);
      return { ...DEFAULT_SHOP_RULES };
    }
  }

  /** As regras de reserva que valem de verdade: só em loja com creche, sempre da própria loja. */
  async booking(shopId: string): Promise<BookingRules> {
    const shop = await this.prisma.shop.findUnique({
      where: { id: shopId },
      select: { businessTypes: true },
    });
    const isCreche = !!shop && isCrecheShop(shop.businessTypes);
    const rules = isCreche ? await this.get(shopId) : DEFAULT_SHOP_RULES;
    return {
      isCreche,
      attendantCanConfirm: rules.attendantCanConfirm,
      responseHours: rules.responseHours,
      vanWeekdays: rules.vanWeekdays,
      closedWeekdays: rules.closedWeekdays,
    };
  }

  /** Quem está logado pode confirmar? E quem chamar quando não pode. */
  async confirmationAccess(shopId: string, role: UserRole): Promise<ConfirmationAccess> {
    const rules = await this.booking(shopId);
    const users = await this.prisma.user.findMany({
      where: { shopId, role: { in: ['dono', 'gerente'] } },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    return {
      canConfirm: canConfirmReservations(role, rules.isCreche, rules.attendantCanConfirm),
      approvers: users.map((u) => u.name),
    };
  }

  /** 403 para quem a creche não deixa confirmar (fila de pedidos e agenda). */
  async assertCanConfirm(shopId: string, role: UserRole): Promise<void> {
    const rules = await this.booking(shopId);
    if (canConfirmReservations(role, rules.isCreche, rules.attendantCanConfirm)) return;
    const { approvers } = await this.confirmationAccess(shopId, role);
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      `Nesta creche quem confirma reservas é o dono ou o gerente. Chame ${approvers.join(' ou ')}.`,
    );
  }

  /** Diz se há van em cada dia do período (dia da semana, exceção da data e calendário). */
  async vanDays(shopId: string, from: string, to: string): Promise<(day: string) => boolean> {
    const rules = await this.booking(shopId);
    const [items, exceptions] = await Promise.all([
      this.prisma.calendarItem.findMany({
        where: { shopId, kind: 'sem_transporte' },
        select: { startDay: true, endDay: true },
      }),
      this.prisma.capacityException.findMany({
        where: { shopId, day: { gte: dbDay(from), lte: dbDay(to) } },
        select: { day: true, transportSeats: true },
      }),
    ]);
    const seats = new Map(exceptions.map((e) => [dayOf(e.day), e.transportSeats]));
    return (day) =>
      vanRunsOn(day, {
        weekdays: rules.vanWeekdays,
        // Sem a regra dos dias da semana, a exceção continua tratada pelos lugares (PET-4).
        exceptionSeats: rules.vanWeekdays === null ? undefined : seats.get(day),
        calendarBlocked: items.some((i) => i.startDay <= day && day <= (i.endDay ?? i.startDay)),
      });
  }

  /** Grava só o que veio; o resto fica como está (ou no padrão, se a loja nunca salvou). */
  async update(shopId: string, isDemo: boolean, input: ShopRulesInput): Promise<ShopRules> {
    if (isDemo) {
      throw new AppError(
        403,
        ERROR_CODES.DEMO_READ_ONLY,
        'Na loja de demonstração isso fica desligado',
      );
    }
    const { vanWeekdays, closedWeekdays, ...rest } = defined(input);
    const patch = {
      ...rest,
      ...(vanWeekdays === undefined
        ? {}
        : { vanWeekdays: vanWeekdays === null ? null : weekdaysToMask(vanWeekdays) }),
      ...(closedWeekdays === undefined ? {} : { closedWeekdays: weekdaysToMask(closedWeekdays) }),
    };
    const { daycareSlots, boardingSlots, vanSeats, overbookPercent } = DEFAULT_SHOP_RULES;
    // Um número só: os limites daqui são os mesmos da Agenda de vagas (shops.*_capacity e transport_seats).
    const limites = defined({
      daycareCapacity: patch.daycareSlots,
      boardingCapacity: patch.boardingSlots,
      transportSeats: patch.vanSeats,
    });
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.shopRules.upsert({
        where: { shopId },
        create: { shopId, daycareSlots, boardingSlots, vanSeats, overbookPercent, ...patch },
        update: patch,
        select: SELECT,
      });
      if (Object.keys(limites).length > 0) await tx.shop.update({ where: { id: shopId }, data: limites });
      return saved;
    });
    return toRules(row);
  }
}

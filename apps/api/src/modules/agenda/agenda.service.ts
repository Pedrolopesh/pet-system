import { Inject, Injectable } from '@nestjs/common';
import {
  type Appointment,
  APPOINTMENT_PHOTO_URL_TTL_SECONDS,
  type appointmentInputSchema,
  type AppointmentStatus,
  type AppointmentUpdate,
  BLOCKING_STATUSES,
  canMove,
  ERROR_CODES,
  FINAL_STATUSES,
  LABELS,
  serviceKindOf,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { notFound } from '../../common/not-found.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  type Booking,
  overCapacityStamp,
} from '../capacity/capacity.rules.js';
import { CapacityService } from '../capacity/capacity.service.js';
import { hhmmOf, vaccineStatus } from '../creche/creche.rules.js';
import { PackageBalanceService, weeklyLimitError } from '../packages/package-balance.service.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';

export const APPOINTMENT_SELECT = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  price: true,
  notes: true,
  saleId: true,
  arrivedAt: true,
  source: true,
  withTransport: true,
  transportPrice: true,
  overCapacity: true,
  overCapacityBy: true,
  overCapacityAt: true,
  startedAt: true,
  readyAt: true,
  photoKey: true,
  client: { select: { id: true, name: true, phone: true } },
  pet: { select: { id: true, name: true, species: true, breed: true } },
  service: { select: { id: true, name: true, serviceLine: true, occupiesSlot: true, performerRole: true } },
  employee: { select: { id: true, name: true } },
} satisfies Prisma.AppointmentSelect;

type Row = Prisma.AppointmentGetPayload<{ select: typeof APPOINTMENT_SELECT }>;
// A chave do arquivo não sai da API: o cliente recebe só o link assinado.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const toAppointment = ({ photoKey: _key, ...a }: Row, photoUrl: string | null = null): Appointment => ({
  ...a,
  photoUrl,
  startedAt: a.startedAt?.toISOString() ?? null,
  readyAt: a.readyAt?.toISOString() ?? null,
  service: {
    id: a.service.id,
    name: a.service.name,
    serviceLine: a.service.serviceLine,
    occupiesSlot: a.service.occupiesSlot,
    serviceKind: serviceKindOf(a.service),
  },
  startsAt: a.startsAt.toISOString(),
  endsAt: a.endsAt.toISOString(),
  overCapacityAt: a.overCapacityAt?.toISOString() ?? null,
  arrivedAt: a.arrivedAt?.toISOString() ?? null,
});

const invalid = (message: string): AppError =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, message);

/** Só dono e gerente confirmam o encaixe acima do limite. */
const cannotOverbook = (): AppError =>
  new AppError(403, ERROR_CODES.FORBIDDEN, 'Só o dono e o gerente podem encaixar acima do limite.');

/**
 * Quem fez a reserva no balcão: `allow` é se pode encaixar acima do limite (dono e gerente).
 * `askSingle`: a tela mostrou o contador do mensal, então dia acima do limite só entra se a
 * diária avulsa foi aceita (PET-76).
 */
export type Actor = {
  id: string;
  allow: boolean;
  askSingle?: boolean;
  /** Teto do encaixe em % do limite do dia; sem ele o encaixe confirmado não tem teto. */
  ceilingPercent?: number | undefined;
};

/** Só a diária ou o turno de creche gasta o mensal. */
const isDaycareSlot = (s: { occupiesSlot: boolean; serviceLine: string }): boolean =>
  s.occupiesSlot && s.serviceLine === 'creche';

@Injectable()
export class AgendaService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
    @Inject(PetPhotoService) private readonly photos: PetPhotoService,
  ) {}

  /** Monta o atendimento com o link da foto (10 minutos), gerado na hora. */
  private async present(row: Row): Promise<Appointment> {
    return toAppointment(row, await this.photos.urlFor(row.photoKey, APPOINTMENT_PHOTO_URL_TTL_SECONDS));
  }

  /** Atendimentos de `days` dias locais a partir de `from` (YYYY-MM-DD). */
  async list(
    shopId: string,
    from: string,
    days: number,
    employeeId?: string,
  ): Promise<Appointment[]> {
    const tz = this.env.SHOP_TIMEZONE;
    const start = startOfLocalDay(new Date(`${from}T12:00:00Z`), tz);
    const end = startOfLocalDay(
      new Date(new Date(`${from}T12:00:00Z`).getTime() + days * 86_400_000),
      tz,
    );
    const rows = await this.prisma.appointment.findMany({
      where: { shopId, startsAt: { gte: start, lt: end }, ...(employeeId ? { employeeId } : {}) },
      select: APPOINTMENT_SELECT,
      orderBy: { startsAt: 'asc' },
    });
    return Promise.all(rows.map((r) => this.present(r)));
  }

  async get(shopId: string, id: string): Promise<Appointment> {
    const row = await this.prisma.appointment.findFirst({
      where: { id, shopId },
      select: APPOINTMENT_SELECT,
    });
    if (!row) throw notFound('Atendimento');
    return this.present(row);
  }

  async create(
    shopId: string,
    // `single` é da rota: aqui quem decide é `actor.askSingle` (chamadas internas não perguntam).
    input: Omit<z.infer<typeof appointmentInputSchema>, 'single'>,
    actor: Actor,
  ): Promise<Appointment> {
    if (input.confirmOverCapacity && !actor.allow) throw cannotOverbook();
    const pet = await this.prisma.pet.findFirst({
      where: { id: input.petId, clientId: input.clientId, client: { shopId } },
      select: { id: true },
    });
    if (!pet) throw invalid('Pet não encontrado para este cliente');
    const service = await this.prisma.product.findFirst({
      where: { id: input.serviceId, shopId, category: 'servico', active: true },
    });
    if (!service) throw invalid('Serviço inválido');
    await this.assertEmployee(shopId, input.employeeId);

    const startsAt = new Date(input.startsAt);
    const minutes = input.durationMinutes ?? service.durationMinutes ?? 60;
    const endsAt = input.endsAt ? new Date(input.endsAt) : new Date(startsAt.getTime() + minutes * 60_000);
    if (endsAt.getTime() <= startsAt.getTime()) throw invalid('A saída precisa ser depois da entrada');
    const transportPrice = await this.transportPrice(shopId, input.withTransport);

    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertFree(tx, shopId, input.employeeId, startsAt, endsAt);
      const booking: Booking = {
        serviceId: service.id,
        petId: input.petId,
        serviceLine: service.serviceLine,
        occupiesSlot: service.occupiesSlot,
        withTransport: input.withTransport,
        startsAt,
        endsAt,
      };
      const conflicts = await this.capacity.reserve(tx, shopId, booking, {
        allow: actor.allow,
        confirmed: input.confirmOverCapacity,
        ...(actor.ceilingPercent === undefined ? {} : { ceilingPercent: actor.ceilingPercent }),
      });
      if (isDaycareSlot(service)) await this.assertOneDaycarePerDay(tx, shopId, input.petId, startsAt);
      // Depois da trava de vagas, a mesma ordem da entrada na creche (dia, depois pet).
      const planCoverage = isDaycareSlot(service)
        ? await this.packages.coverDay(tx, shopId, input.petId, startsAt)
        : null;
      if (planCoverage === false && actor.askSingle) throw weeklyLimitError();
      return tx.appointment.create({
        data: {
          planCoverage,
          shopId,
          clientId: input.clientId,
          petId: input.petId,
          serviceId: service.id,
          employeeId: input.employeeId,
          startsAt,
          endsAt,
          price: service.price,
          notes: input.notes,
          withTransport: input.withTransport,
          transportPrice,
          ...overCapacityStamp(conflicts, actor.allow ? actor.id : null, new Date()),
        },
        select: APPOINTMENT_SELECT,
      });
    });
    return this.present(row);
  }

  /** Remarca, troca o profissional ou edita a observação. Atendimento encerrado não muda. */
  async update(shopId: string, id: string, input: AppointmentUpdate, actor: Actor): Promise<Appointment> {
    if (input.confirmOverCapacity && !actor.allow) throw cannotOverbook();
    const current = await this.prisma.appointment.findFirst({ where: { id, shopId } });
    if (!current) throw notFound('Atendimento');
    if (FINAL_STATUSES.includes(current.status)) {
      throw new AppError(
        409,
        ERROR_CODES.INVALID_STATUS,
        'Atendimento encerrado não pode ser alterado',
      );
    }
    const employeeId = input.employeeId === undefined ? current.employeeId : input.employeeId;
    if (input.employeeId !== undefined) await this.assertEmployee(shopId, employeeId);
    const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
    const minutes =
      input.durationMinutes ?? (current.endsAt.getTime() - current.startsAt.getTime()) / 60_000;
    const endsAt = input.endsAt
      ? new Date(input.endsAt)
      : new Date(startsAt.getTime() + minutes * 60_000);
    if (endsAt.getTime() <= startsAt.getTime()) throw invalid('A saída precisa ser depois da entrada');
    const service = await this.prisma.product.findFirst({
      where: { id: current.serviceId, shopId },
      select: { serviceLine: true, occupiesSlot: true },
    });
    if (!service) throw notFound('Serviço');
    if ((input.startsAt || input.endsAt) && service.serviceLine !== 'hospedagem')
      await this.assertOpenHours(shopId, startsAt, endsAt);
    const withTransport = input.withTransport ?? current.withTransport;
    const transportPrice =
      withTransport && !current.withTransport
        ? await this.transportPrice(shopId, true)
        : current.transportPrice;

    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertFree(tx, shopId, employeeId, startsAt, endsAt, id);
      const booking: Booking = {
        serviceId: current.serviceId,
        petId: current.petId,
        serviceLine: service.serviceLine,
        occupiesSlot: service.occupiesSlot,
        withTransport,
        startsAt,
        endsAt,
      };
      const conflicts = await this.capacity.reserve(tx, shopId, booking, {
        allow: actor.allow,
        confirmed: input.confirmOverCapacity ?? false,
        ignoreId: id,
      });
      const stamp = overCapacityStamp(conflicts, actor.allow ? actor.id : null, new Date());
      if (isDaycareSlot(service) && localDay(startsAt, this.env.SHOP_TIMEZONE) !== localDay(current.startsAt, this.env.SHOP_TIMEZONE))
        await this.assertOneDaycarePerDay(tx, shopId, current.petId, startsAt, id);
      // Remarcado para outro dia: conta de novo na semana de destino. Só trocar a hora não muda.
      const tz = this.env.SHOP_TIMEZONE;
      const coverage =
        localDay(startsAt, tz) !== localDay(current.startsAt, tz) && isDaycareSlot(service)
          ? { planCoverage: await this.packages.coverDay(tx, shopId, current.petId, startsAt, id) }
          : {};
      if (coverage.planCoverage === false && actor.askSingle) throw weeklyLimitError();
      return tx.appointment.update({
        where: { id },
        data: {
          ...coverage,
          employeeId,
          startsAt,
          endsAt,
          withTransport,
          transportPrice,
          ...stamp,
          ...(input.notes === undefined ? {} : { notes: input.notes }),
        },
        select: APPOINTMENT_SELECT,
      });
    });
    return this.present(row);
  }

  /** Avança no fluxo (agendado → confirmado → em atendimento → pronto → concluído) ou cancela. */
  async setStatus(shopId: string, id: string, status: AppointmentStatus): Promise<Appointment> {
    const current = await this.prisma.appointment.findFirst({
      where: { id, shopId },
      select: {
        status: true,
        arrivedAt: true,
        readyAt: true,
        departedAt: true,
        petId: true,
        service: { select: { occupiesSlot: true, performerRole: true } },
      },
    });
    if (!current) throw notFound('Atendimento');
    // Começar a diária pela Agenda é dar entrada: com vacina vencida, o motivo (ou a recusa) é
    // pedido na tela Hoje, então aqui não passa.
    if (
      current.service.occupiesSlot &&
      !current.arrivedAt &&
      // Quem já está em atendimento (ou pronto) entrou antes: a gaveta de entrada não conclui mais.
      ['agendado', 'confirmado'].includes(current.status) &&
      ['em_atendimento', 'pronto', 'concluido'].includes(status)
    ) {
      const vaccines = await this.prisma.vaccination.findMany({
        where: { shopId, petId: current.petId },
        select: { petId: true, vaccine: true, appliedAt: true, nextDoseAt: true },
      });
      if (vaccineStatus(vaccines, localDay(new Date(), this.env.SHOP_TIMEZONE)).state === 'vencida')
        throw new AppError(
          409,
          ERROR_CODES.VALIDATION_ERROR,
          'Vacina vencida: a entrada, com a conduta e o motivo, é registrada no dia da reserva pela gaveta de entrada. Remarque para hoje ou registre a entrada no dia',
        );
    }
    // Diária de creche/hotel: o quadro "Hoje" lê a hora de cada passo, então a Agenda a grava
    // também (sem sobrescrever o que a recepção já registrou).
    const stamps: Prisma.AppointmentUpdateManyMutationInput = {};
    if (current.service.occupiesSlot || current.service.performerRole === 'banho') {
      const at = new Date();
      if (['em_atendimento', 'pronto', 'concluido'].includes(status) && !current.arrivedAt)
        stamps.arrivedAt = at;
      if (['pronto', 'concluido'].includes(status) && !current.readyAt) stamps.readyAt = at;
      if (status === 'concluido' && !current.departedAt) stamps.departedAt = at;
    }
    if (!canMove(current.status, status)) {
      throw new AppError(
        409,
        ERROR_CODES.INVALID_STATUS,
        `Não dá para passar de "${LABELS.status[current.status]}" para "${LABELS.status[status]}"`,
      );
    }
    // PET-235: a hora de início e a de fim vêm do servidor, só de uma transição válida.
    const now = new Date();
    if (status === 'em_atendimento') stamps.startedAt = now;
    if (status === 'pronto') stamps.readyAt = current.readyAt ?? now;
    // Condicional no status de origem: duas mudanças ao mesmo tempo não pulam etapas. A baixa do
    // pacote (se houver) acontece na mesma transação, uma vez só por atendimento (PET-44).
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        where: { id, shopId, status: current.status },
        data: { status, ...stamps },
      });
      if (count !== 1)
        throw new AppError(409, ERROR_CODES.INVALID_STATUS, 'O atendimento mudou. Atualize a agenda.');
      if (status !== 'concluido') return;
      const appointment = await tx.appointment.findUniqueOrThrow({
        where: { id },
        select: { petId: true, startsAt: true },
      });
      await this.packages.useForAppointment(tx, shopId, {
        id,
        petId: appointment.petId,
        startsAt: appointment.startsAt,
      });
    });
    return this.present(
      await this.prisma.appointment.findUniqueOrThrow({
        where: { id },
        select: APPOINTMENT_SELECT,
      }),
    );
  }

  /** Remarcar respeita o horário de funcionamento da loja (começo e fim dentro do mesmo dia). */
  private async assertOpenHours(shopId: string, startsAt: Date, endsAt: Date): Promise<void> {
    const shop = await this.prisma.shop.findUnique({
      where: { id: shopId },
      select: { opensAt: true, closesAt: true },
    });
    if (!shop) return;
    const tz = this.env.SHOP_TIMEZONE;
    const start = hhmmOf(startsAt, tz);
    const sameDay = localDay(startsAt, tz) === localDay(endsAt, tz);
    if (start < shop.opensAt || start >= shop.closesAt || !sameDay || hhmmOf(endsAt, tz) > shop.closesAt)
      throw invalid(
        `A loja funciona das ${shop.opensAt} às ${shop.closesAt}. Escolha um horário em que o atendimento comece e termine dentro desse período.`,
      );
  }

  /** Uma diária de creche por pet por dia: a segunda é recusada e a mensagem diz o que fazer. */
  private async assertOneDaycarePerDay(
    tx: Prisma.TransactionClient,
    shopId: string,
    petId: string,
    startsAt: Date,
    ignoreId?: string,
  ): Promise<void> {
    const from = startOfLocalDay(startsAt, this.env.SHOP_TIMEZONE);
    const dup = await tx.appointment.findFirst({
      where: {
        shopId,
        petId,
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
        startsAt: { gte: from, lt: new Date(from.getTime() + 86_400_000) },
        status: { notIn: ['cancelado', 'faltou'] },
        service: { occupiesSlot: true, serviceLine: 'creche' },
      },
      select: { id: true },
    });
    if (dup)
      throw new AppError(
        409,
        ERROR_CODES.VALIDATION_ERROR,
        'O pet já tem diária de creche nesse dia. Abra a que existe na Agenda ou escolha outro dia.',
      );
  }

  private async assertEmployee(shopId: string, employeeId: string | null): Promise<void> {
    if (!employeeId) return;
    const ok = await this.prisma.employee.findFirst({
      where: { id: employeeId, shopId, active: true },
    });
    if (!ok) throw invalid('Profissional inválido');
  }

  /**
   * O profissional não pode ter dois atendimentos ao mesmo tempo. A trava (advisory lock) por
   * profissional faz a checagem e a gravação acontecerem uma de cada vez, sem corrida.
   */
  private async assertFree(
    tx: Prisma.TransactionClient,
    shopId: string,
    employeeId: string | null,
    startsAt: Date,
    endsAt: Date,
    ignoreId?: string,
  ): Promise<void> {
    if (!employeeId) return;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employeeId}))`;
    const clash = await tx.appointment.findFirst({
      where: {
        shopId,
        employeeId,
        status: { in: BLOCKING_STATUSES },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
      },
      select: { startsAt: true, pet: { select: { name: true } } },
    });
    if (clash) {
      throw new AppError(
        409,
        ERROR_CODES.SLOT_TAKEN,
        `O profissional já tem atendimento nesse horário (${clash.pet.name})`,
        {
          startsAt: clash.startsAt.toISOString(),
        },
      );
    }
  }

  /**
   * Preço do transporte (centavos) do serviço de transporte da loja, gravado na reserva. null se
   * a loja não tem serviço de transporte.
   */
  private transportPrice(shopId: string, withTransport: boolean): Promise<number | null> {
    if (!withTransport) return Promise.resolve(null);
    return this.prisma.product
      .findFirst({
        where: { shopId, category: 'servico', active: true, serviceLine: 'transporte' },
        orderBy: { name: 'asc' },
        select: { price: true },
      })
      .then((s) => s?.price ?? null);
  }

}
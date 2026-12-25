import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  BLOCKING_STATUSES,
  ERROR_CODES,
  type PetSize,
  type PetSizeInput,
  type ShopRules,
  TURMAS,
  type TurmaId,
  turmaOf,
  type TurmasDay,
  type TurmaUsage,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { dbDay } from '../capacity/capacity.rules.js';
import { CapacityService, OCCUPYING_SELECT, occupyingUsage } from '../capacity/capacity.service.js';
import { RulesService } from '../rules/rules.service.js';

/** Pet como a regra da turma lê. */
export type TurmaPet = {
  birthDate: Date | null;
  weightKg: number | null;
  size: PetSize | null;
};

const isoDay = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** A turma do pet nas faixas da creche (idade, peso e porte escolhido à mão). */
export const turmaFor = (pet: TurmaPet, today: string, rules: ShopRules): TurmaId | null =>
  turmaOf({ birthDate: isoDay(pet.birthDate), weightKg: pet.weightKg, size: pet.size }, today, rules);

const LIMIT_OF: Record<TurmaId, keyof ShopRules> = {
  filhotes: 'turmaSlotsFilhotes',
  pequenos: 'turmaSlotsPequenos',
  medios: 'turmaSlotsMedios',
  grandes: 'turmaSlotsGrandes',
};

/** Lotação de uma turma; sem número definido, não limita nada. */
export const turmaLimit = (rules: ShopRules, turma: TurmaId): number | null =>
  rules[LIMIT_OF[turma]] as number | null;

/**
 * Lugares do dia por turma e hotel (PET-120). Sai das mesmas reservas que a ocupação da creche
 * (CapacityService.occupancy), então a soma das turmas e dos sem turma bate com "x de y".
 */
@Injectable()
export class CrecheTurmasService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async day(shopId: string, day: string): Promise<TurmasDay> {
    const tz = this.env.SHOP_TIMEZONE;
    const [occ, rules, rows] = await Promise.all([
      this.capacity.occupancy(shopId, day, 1).then((o) => o[0]!),
      this.rules.forCheck(shopId),
      this.prisma.appointment.findMany({
        where: {
          shopId,
          status: { in: BLOCKING_STATUSES },
          startsAt: { lt: dbDay(addDays(day, 2)) },
          endsAt: { gte: dbDay(addDays(day, -1)) },
        },
        select: {
          ...OCCUPYING_SELECT,
          pet: { select: { id: true, name: true, birthDate: true, weightKg: true, size: true } },
        },
        orderBy: { startsAt: 'asc' },
      }),
    ]);
    const today = localDay(this.clock.now(), tz);
    const by = new Map<TurmaId, TurmaUsage['pets']>(TURMAS.map((t) => [t, []]));
    const semTurma: TurmasDay['semTurma'] = [];
    const hotel: TurmasDay['hotel']['pets'] = [];
    for (const a of rows) {
      const usage = occupyingUsage(a, tz);
      const who = { petId: a.pet.id, petName: a.pet.name };
      if (usage.boarding.includes(day)) hotel.push(who);
      if (!usage.daycare.includes(day)) continue;
      const turma = turmaFor(a.pet, today, rules);
      if (turma) by.get(turma)!.push(who);
      else semTurma.push(who);
    }
    return {
      day,
      daycare: occ.daycare,
      turmas: TURMAS.map((turma) => ({
        turma,
        used: by.get(turma)!.length,
        limit: turmaLimit(rules, turma),
        pets: by.get(turma)!,
      })),
      semTurma,
      hotel: { used: occ.boarding.used, limit: occ.boarding.limit, pets: hotel },
    };
  }

  /** Corrige peso e/ou turma (porte) do pet, na própria tela. Devolve a turma que ficou. */
  async setSize(
    shopId: string,
    petId: string,
    input: PetSizeInput,
  ): Promise<{ petId: string; turma: TurmaId | null }> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, client: { shopId } },
      select: { id: true },
    });
    if (!pet) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Pet não encontrado');
    const updated = await this.prisma.pet.update({
      where: { id: pet.id },
      data: {
        ...(input.weightKg !== undefined ? { weightKg: input.weightKg } : {}),
        ...(input.size !== undefined ? { size: input.size } : {}),
      },
      select: { birthDate: true, weightKg: true, size: true },
    });
    const rules = await this.rules.forCheck(shopId);
    const today = localDay(this.clock.now(), this.env.SHOP_TIMEZONE);
    return { petId: pet.id, turma: turmaFor(updated, today, rules) };
  }
}

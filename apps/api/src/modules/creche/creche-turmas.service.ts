import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  BLOCKING_STATUSES,
  ERROR_CODES,
  type PetSizeInput,
  type PetSizeResult,
  type TurmaId,
  TURMAS,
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
import { turmaFor, turmaLimit } from '../capacity/turma.rules.js';
import { RulesService } from '../rules/rules.service.js';

export { turmaFor, turmaLimit, type TurmaPet } from '../capacity/turma.rules.js';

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
          // Pago no caixa e ainda na casa (concluído, com entrada e sem saída) segue ocupando lugar,
          // como no quadro Hoje; quem já saiu não conta.
          OR: [
            { status: { in: BLOCKING_STATUSES } },
            { status: 'concluido', arrivedAt: { not: null }, departedAt: null },
          ],
          startsAt: { lt: dbDay(addDays(day, 2)) },
          endsAt: { gte: dbDay(addDays(day, -1)) },
        },
        select: {
          ...OCCUPYING_SELECT,
          status: true,
          pet: {
            select: {
              id: true,
              name: true,
              species: true,
              breed: true,
              birthDate: true,
              weightKg: true,
              size: true,
            },
          },
        },
        orderBy: { startsAt: 'asc' },
      }),
    ]);
    const today = localDay(this.clock.now(), tz);
    const by = new Map<TurmaId, TurmaUsage['pets']>(TURMAS.map((t) => [t, []]));
    const semTurma: TurmasDay['semTurma'] = [];
    const hotel: TurmasDay['hotel']['pets'] = [];
    // Pagos no caixa e ainda na casa: a ocupação do banco não os conta, o quadro Hoje conta.
    let extraDaycare = 0;
    let extraBoarding = 0;
    for (const a of rows) {
      const usage = occupyingUsage(a, tz);
      if (a.status === 'concluido') {
        if (usage.daycare.includes(day)) extraDaycare += 1;
        if (usage.boarding.includes(day)) extraBoarding += 1;
      }
      const who = {
        petId: a.pet.id,
        petName: a.pet.name,
        species: a.pet.species,
        breed: a.pet.breed,
      };
      if (usage.boarding.includes(day)) hotel.push(who);
      if (!usage.daycare.includes(day)) continue;
      const turma = turmaFor(a.pet, today, rules);
      if (turma) by.get(turma)!.push(who);
      else semTurma.push(who);
    }
    return {
      day,
      daycare: { used: occ.daycare.used + extraDaycare, limit: occ.daycare.limit },
      turmas: TURMAS.map((turma) => ({
        turma,
        used: by.get(turma)!.length,
        limit: turmaLimit(rules, turma),
        pets: by.get(turma)!,
      })),
      semTurma,
      hotel: { used: occ.boarding.used + extraBoarding, limit: occ.boarding.limit, pets: hotel },
    };
  }

  /** Corrige peso e/ou turma (porte) do pet, na própria tela. Devolve a turma que ficou. */
  async setSize(shopId: string, petId: string, input: PetSizeInput): Promise<PetSizeResult> {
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

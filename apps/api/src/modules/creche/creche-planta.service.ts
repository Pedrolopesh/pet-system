import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_ROOMS,
  ERROR_CODES,
  type MoveRoomResult,
  type PlantaConfig,
  type PlantaConfigInput,
  plantaConfigSchema,
  STAY_KINDS,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Planta do dia (PET-122): cômodos da creche e onde cada pet está.
 * Sem configuração salva vale o modelo pronto do contrato.
 */
@Injectable()
export class CrechePlantaService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async config(shopId: string): Promise<PlantaConfig> {
    const row = await this.prisma.crechePlanta.findUnique({ where: { shopId } });
    const parsed = row ? plantaConfigSchema.safeParse({ rooms: row.rooms }) : null;
    if (!parsed?.success) return { rooms: DEFAULT_ROOMS, custom: false };
    return { rooms: parsed.data.rooms, custom: true };
  }

  async save(shopId: string, input: PlantaConfigInput): Promise<PlantaConfig> {
    const parsed = plantaConfigSchema.parse(input);
    await this.prisma.crechePlanta.upsert({
      where: { shopId },
      create: { shopId, rooms: parsed.rooms },
      update: { rooms: parsed.rooms },
    });
    // Visita guardada num cômodo que saiu da planta volta ao cômodo padrão da turma.
    await this.prisma.appointment.updateMany({
      where: { shopId, roomKey: { not: null, notIn: parsed.rooms.map((r) => r.key) } },
      data: { roomKey: null },
    });
    return this.config(shopId);
  }

  /** Volta ao modelo pronto; as visitas movidas voltam ao cômodo padrão. */
  async reset(shopId: string): Promise<PlantaConfig> {
    await this.prisma.crechePlanta.deleteMany({ where: { shopId } });
    await this.prisma.appointment.updateMany({
      where: { shopId, roomKey: { not: null, notIn: DEFAULT_ROOMS.map((r) => r.key) } },
      data: { roomKey: null },
    });
    return this.config(shopId);
  }

  /** Move o pet de cômodo (ou devolve ao padrão com roomKey null). Só quem está na casa. */
  async move(
    shopId: string,
    appointmentId: string,
    roomKey: string | null,
  ): Promise<MoveRoomResult> {
    const a = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, shopId },
      select: { id: true, arrivedAt: true, departedAt: true, status: true },
    });
    if (!a) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Atendimento não encontrado');
    // Mesmo critério do quadro: na casa é quem tem entrada ou está em atendimento/pronto, sem saída.
    if ((!a.arrivedAt && a.status !== 'em_atendimento' && a.status !== 'pronto') || a.departedAt)
      throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'Só dá para mover quem está na casa');
    if (roomKey !== null) {
      const { rooms } = await this.config(shopId);
      const room = rooms.find((r) => r.key === roomKey);
      if (!room) throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'Cômodo não existe nesta planta');
      if (!STAY_KINDS.includes(room.kind))
        throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'Este cômodo não é para o pet ficar');
    }
    // Condicionado a quem ainda não saiu: não move quem saiu no meio do toque.
    const { count } = await this.prisma.appointment.updateMany({
      where: { id: a.id, shopId, departedAt: null },
      data: { roomKey },
    });
    if (count !== 1) throw new AppError(409, ERROR_CODES.INVALID_STATUS, 'Este pet acabou de sair');
    return { appointmentId: a.id, roomKey };
  }
}

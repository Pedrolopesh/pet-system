import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CALENDAR_FIXED_LABELS, type CalendarItem, type calendarItemSchema } from '@petsystem/contracts';
import type { z } from 'zod';

import { PrismaService } from '../../prisma/prisma.service.js';

const LIST_LIMIT = 500;

const SELECT = {
  id: true,
  kind: true,
  startDay: true,
  endDay: true,
  title: true,
  description: true,
} as const;

const toItem = (r: {
  id: string;
  kind: CalendarItem['kind'];
  startDay: string;
  endDay: string | null;
  title: string | null;
  description: string | null;
}): CalendarItem => ({
  id: r.id,
  kind: r.kind,
  startDay: r.startDay,
  endDay: r.endDay,
  title: r.kind === 'evento' ? (r.title ?? '') : CALENDAR_FIXED_LABELS[r.kind],
  description: r.description,
});

/**
 * Calendário compartilhado da creche (PET-43). Os dias são texto AAAA-MM-DD no fuso da loja,
 * como no diário e nos avisos. Remover só preenche removedAt: nada sai do banco.
 */
@Injectable()
export class CalendarService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Itens ativos da loja, do mais próximo ao mais distante. Serve a equipe e o tutor. */
  async list(shopId: string): Promise<CalendarItem[]> {
    const rows = await this.prisma.calendarItem.findMany({
      where: { shopId, removedAt: null },
      orderBy: [{ startDay: 'asc' }, { createdAt: 'asc' }],
      take: LIST_LIMIT,
      select: SELECT,
    });
    return rows.map(toItem);
  }

  async create(shopId: string, input: z.output<typeof calendarItemSchema>): Promise<CalendarItem> {
    return toItem(await this.prisma.calendarItem.create({ data: { shopId, ...input }, select: SELECT }));
  }

  async update(
    shopId: string,
    id: string,
    input: z.output<typeof calendarItemSchema>,
  ): Promise<CalendarItem> {
    await this.mustExist(shopId, id);
    return toItem(await this.prisma.calendarItem.update({ where: { id }, data: input, select: SELECT }));
  }

  async remove(shopId: string, id: string): Promise<void> {
    await this.mustExist(shopId, id);
    await this.prisma.calendarItem.update({ where: { id }, data: { removedAt: new Date() } });
  }

  /**
   * Reabre um dia fechado (PET-245): tira o dia dos itens "sem creche" que o cobrem. Item de vários
   * dias é cortado (o dia sai, o resto continua fechado). Devolve quantos itens mudaram.
   */
  async reopenDay(shopId: string, day: string): Promise<number> {
    const rows = await this.prisma.calendarItem.findMany({
      where: { shopId, kind: 'sem_creche', removedAt: null, startDay: { lte: day } },
      select: { id: true, startDay: true, endDay: true, description: true },
    });
    const hit = rows.filter((r) => (r.endDay ?? r.startDay) >= day);
    const shift = (d: string, n: number) =>
      new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
    for (const r of hit) {
      const end = r.endDay ?? r.startDay;
      const before = r.startDay < day ? shift(day, -1) : null;
      const after = end > day ? shift(day, 1) : null;
      if (!before && !after) {
        await this.prisma.calendarItem.update({ where: { id: r.id }, data: { removedAt: new Date() } });
        continue;
      }
      if (before) {
        await this.prisma.calendarItem.update({
          where: { id: r.id },
          data: { endDay: before === r.startDay ? null : before },
        });
        if (after)
          await this.prisma.calendarItem.create({
            data: { shopId, kind: 'sem_creche', startDay: after, endDay: after === end ? null : end },
          });
      } else {
        await this.prisma.calendarItem.update({
          where: { id: r.id },
          data: { startDay: after!, endDay: after === end ? null : end },
        });
      }
    }
    return hit.length;
  }

  /** Item da loja e ainda ativo; de outra loja ou já removido, é 404. */
  private async mustExist(shopId: string, id: string): Promise<void> {
    const found = await this.prisma.calendarItem.findFirst({
      where: { id, shopId, removedAt: null },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Item do calendário não encontrado');
  }
}

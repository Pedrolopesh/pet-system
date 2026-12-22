import { Inject, Injectable } from '@nestjs/common';
import {
  type CalendarItem,
  type CrechePainel,
  type DaySituation,
  type PainelDay,
  type PainelTask,
} from '@petsystem/contracts';

import { Clock } from '../../common/clock.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CalendarService } from '../calendar/calendar.service.js';
import { CapacityService } from '../capacity/capacity.service.js';

const WEEK = 7;
const CLOSED_LOOKAHEAD = 60;

/** O item do calendário cobre o dia? (item de um dia só ou período, ambos inclusive) */
const covers = (item: CalendarItem, day: string): boolean =>
  item.startDay <= day && day <= (item.endDay ?? item.startDay);

@Injectable()
export class CrecheService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CapacityService) private readonly capacity: CapacityService,
    @Inject(CalendarService) private readonly calendar: CalendarService,
    @Inject(ENV) private readonly env: Env,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async painel(shopId: string): Promise<CrechePainel> {
    const now = this.clock.now();
    const tz = this.env.SHOP_TIMEZONE;
    const today = localDay(now, tz);
    const [occupancy, items] = await Promise.all([
      this.capacity.occupancy(shopId, today, CLOSED_LOOKAHEAD),
      this.calendar.list(shopId),
    ]);
    const closed = (day: string) => items.some((i) => i.kind === 'sem_creche' && covers(i, day));
    const noVan = (day: string) => items.some((i) => i.kind === 'sem_transporte' && covers(i, day));

    const week: PainelDay[] = occupancy.slice(0, WEEK).map((o) => {
      const fechada = closed(o.day);
      const hotelAberto = (o.boarding.limit ?? 0) > 0;
      const lotada = o.daycare.limit !== null && o.daycare.used >= o.daycare.limit;
      let situation: DaySituation = 'aberta';
      if (fechada) situation = hotelAberto ? 'so_hotel' : 'fechada';
      else if (lotada) situation = 'lotada';
      return {
        day: o.day,
        daycare: o.daycare,
        boarding: o.boarding,
        transport: (o.transport.limit ?? 0) > 0 && !noVan(o.day),
        situation,
      };
    });

    const first = occupancy[0]!;
    const hoje = week[0]!;
    const nextClosedDay = occupancy.map((o) => o.day).find((d, i) => i > 0 && closed(d));
    const nextClosed = nextClosedDay
      ? {
          day: nextClosedDay,
          note:
            items.find((i) => i.kind === 'sem_creche' && covers(i, nextClosedDay))?.description ??
            '',
        }
      : null;

    const [birthdays, tasks] = await Promise.all([
      this.birthdays(shopId, today),
      this.tasks(shopId, today, week),
    ]);

    return {
      today,
      daycare: first.daycare,
      boarding: first.boarding,
      transport: { available: hoje.transport, pets: first.transport.used, seats: first.transport },
      nextClosed,
      week,
      tasks,
      birthdays,
    };
  }

  /** Pets que fazem aniversário hoje (mês e dia da data de nascimento). */
  private async birthdays(shopId: string, today: string): Promise<string[]> {
    const md = today.slice(5);
    const rows = await this.prisma.pet.findMany({
      where: { client: { shopId }, birthDate: { not: null } },
      select: { name: true, birthDate: true },
      orderBy: { name: 'asc' },
    });
    return rows
      .filter((r) => r.birthDate && r.birthDate.toISOString().slice(5, 10) === md)
      .map((r) => r.name);
  }

  /** O que o dono precisa resolver, calculado dos dados (nada fixo). */
  private async tasks(shopId: string, today: string, week: PainelDay[]): Promise<PainelTask[]> {
    const tasks: PainelTask[] = [];
    const lotados = week.filter((d) => d.situation === 'lotada');
    if (lotados.length)
      tasks.push({
        id: 'dias-lotados',
        title:
          lotados.length === 1
            ? 'Um dia lotado nesta semana'
            : `${lotados.length} dias lotados nesta semana`,
        detail: 'Confira a lista de espera e libere vagas se alguém desistir.',
        action: 'Abrir',
        href: '/app/vagas/',
      });

    const venc = await this.prisma.vaccination.findMany({
      where: { shopId, nextDoseAt: { lt: new Date(`${today}T00:00:00Z`) } },
      select: { petId: true, pet: { select: { name: true } } },
      distinct: ['petId'],
      take: 50,
    });
    if (venc.length)
      tasks.push({
        id: 'vacinas',
        title: venc.length === 1 ? 'Uma vacina vencida' : `${venc.length} pets com vacina vencida`,
        detail: `${venc
          .slice(0, 3)
          .map((v) => v.pet.name)
          .join(', ')}${venc.length > 3 ? ' e outros' : ''}. Avise os tutores antes da entrada.`,
        action: 'Ver pets',
        href: '/app/clientes/',
      });

    const semTransporte = await this.prisma.product.count({
      where: { shopId, active: true, billingType: 'transporte', price: 0 },
    });
    if (semTransporte)
      tasks.push({
        id: 'transporte-sem-preco',
        title: 'Transporte sem preço',
        detail: 'Há trecho de transporte cadastrado com preço zero.',
        action: 'Editar',
        href: '/app/produtos/',
      });
    return tasks;
  }
}

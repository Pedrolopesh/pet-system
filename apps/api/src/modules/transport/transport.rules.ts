import type { TransportLeg, TransportSettings, TransportStopStatus } from '@petsystem/contracts';

import { startOfLocalDay } from '../../common/time.js';

/** Minutos desde meia-noite de um horário HH:MM. */
export const hhmmToMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Janela (início e fim, em HH:MM) da perna na configuração da loja. */
export const legWindow = (
  settings: TransportSettings,
  leg: TransportLeg,
): { start: string; end: string } =>
  leg === 'ida'
    ? { start: settings.pickupStart, end: settings.pickupEnd }
    : { start: settings.returnStart, end: settings.returnEnd };

/** Início do dia local (AAAA-MM-DD) no fuso da loja, como instante UTC. */
export const localDayStart = (day: string, timeZone: string): Date =>
  startOfLocalDay(new Date(`${day}T12:00:00Z`), timeZone);

/** Instante da janela (dia local + HH:MM) no fuso da loja. */
export const windowInstant = (day: string, hhmm: string, timeZone: string): Date => {
  const base = localDayStart(day, timeZone);
  return new Date(base.getTime() + hhmmToMinutes(hhmm) * 60_000);
};

export type ForecastInput = {
  position: number;
  status: TransportStopStatus;
  actualAt: Date | null;
};

export type Forecast = {
  estimatedAt: Date | null;
  late: boolean;
  warn: boolean;
};

/**
 * Previsão por parada: início da janela mais a posição vezes os minutos por parada, corrigida
 * pela hora real da última parada concluída (peguei/entreguei), somando as posições restantes
 * vezes os minutos por parada, para mais e para menos. Pulada não é âncora e não tem hora:
 * a previsão dela fica null. Concluída usa a própria hora real.
 */
export function forecastStops(
  stops: ForecastInput[],
  windowStart: Date,
  windowEnd: Date,
  minutesPerStop: number,
  lateMinutes: number,
  warnStops: number,
): Forecast[] {
  const ordered = [...stops].sort((a, b) => a.position - b.position);
  const lateAfter = windowEnd.getTime() + lateMinutes * 60_000;
  // Quantas paradas ainda não concluídas faltam a partir de cada índice (para o aviso).
  const remainingFrom = ordered.map((_, i) => {
    let count = 0;
    for (let j = i; j < ordered.length; j++) {
      const s = ordered[j]!;
      if (s.status === 'pendente' || s.status === 'pulada') count++;
    }
    return count;
  });
  // A primeira parada é o início da janela: a âncora virtual fica na posição 1.
  let anchorPosition = 1;
  let anchorTime = windowStart;
  return ordered.map((stop, i) => {
    if (stop.status === 'peguei' || stop.status === 'entreguei') {
      if (stop.actualAt) {
        anchorPosition = stop.position;
        anchorTime = stop.actualAt;
      }
      return {
        estimatedAt: stop.actualAt,
        late: false,
        warn: false,
      };
    }
    if (stop.status === 'pulada') {
      return { estimatedAt: null, late: false, warn: remainingFrom[i]! <= warnStops };
    }
    const estimatedAt = new Date(
      anchorTime.getTime() + (stop.position - anchorPosition) * minutesPerStop * 60_000,
    );
    return {
      estimatedAt,
      late: estimatedAt.getTime() > lateAfter,
      warn: remainingFrom[i]! <= warnStops,
    };
  });
}

/** Endereço de busca: o do pet, quando preenchido; senão, o do tutor. */
export const resolveAddress = (petAddress: string | null | undefined, tutorAddress: string): string =>
  petAddress?.trim() ? petAddress.trim() : tutorAddress.trim();

export type RouteCandidate = {
  appointmentId: string;
  clientCreatedAt: Date;
};

/**
 * Ordem sugerida da rota: a do último dia com rota (ids na ordem daquele dia); quem não
 * estava naquela rota entra depois, pela ordem de cadastro do cliente (mais antigo primeiro).
 * Sem histórico, só a ordem de cadastro.
 */
export function orderForRoute(
  candidates: RouteCandidate[],
  historyOrder: string[] | null,
): RouteCandidate[] {
  if (!historyOrder?.length) {
    return [...candidates].sort(
      (a, b) =>
        a.clientCreatedAt.getTime() - b.clientCreatedAt.getTime() ||
        a.appointmentId.localeCompare(b.appointmentId),
    );
  }
  const rank = new Map(historyOrder.map((id, i) => [id, i]));
  return [...candidates].sort((a, b) => {
    const ra = rank.get(a.appointmentId);
    const rb = rank.get(b.appointmentId);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return (
      a.clientCreatedAt.getTime() - b.clientCreatedAt.getTime() ||
      a.appointmentId.localeCompare(b.appointmentId)
    );
  });
}

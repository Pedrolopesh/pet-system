import { describe, expect, it } from 'vitest';

import { forecastStops, orderForRoute, resolveAddress } from './transport.rules.js';

const at = (hhmm: string): Date => new Date(`2026-11-10T${hhmm}:00Z`);
const start = at('07:00');
const end = at('08:00');

const stop = (position: number, status: 'pendente' | 'peguei' | 'entreguei' | 'pulada', actualAt?: string) => ({
  position,
  status,
  actualAt: actualAt ? new Date(actualAt) : null,
});

describe('previsão da rota (PET-191)', () => {
  it('janela 7h-8h, 15 min por parada: Ana 7h00, Bruno 7h15, Carla 7h30, Diego 7h45', () => {
    const [ana, bruno, carla, diego] = forecastStops(
      [stop(1, 'pendente'), stop(2, 'pendente'), stop(3, 'pendente'), stop(4, 'pendente')],
      start,
      end,
      15,
      15,
      2,
    );
    expect(ana?.estimatedAt?.toISOString()).toBe('2026-11-10T07:00:00.000Z');
    expect(bruno?.estimatedAt?.toISOString()).toBe('2026-11-10T07:15:00.000Z');
    expect(carla?.estimatedAt?.toISOString()).toBe('2026-11-10T07:30:00.000Z');
    expect(diego?.estimatedAt?.toISOString()).toBe('2026-11-10T07:45:00.000Z');
  });

  it('Bruno marcado às 7h22 deixa Carla 7h37 e Diego 7h52', () => {
    const [, , carla, diego] = forecastStops(
      [
        stop(1, 'peguei', '2026-11-10T07:00:00Z'),
        stop(2, 'peguei', '2026-11-10T07:22:00Z'),
        stop(3, 'pendente'),
        stop(4, 'pendente'),
      ],
      start,
      end,
      15,
      15,
      2,
    );
    expect(carla?.estimatedAt?.toISOString()).toBe('2026-11-10T07:37:00.000Z');
    expect(diego?.estimatedAt?.toISOString()).toBe('2026-11-10T07:52:00.000Z');
  });

  it('Bruno às 7h08 deixa Carla 7h23 (corrige para menos)', () => {
    const [, , carla] = forecastStops(
      [stop(1, 'peguei', '2026-11-10T07:00:00Z'), stop(2, 'peguei', '2026-11-10T07:08:00Z'), stop(3, 'pendente')],
      start,
      end,
      15,
      15,
      2,
    );
    expect(carla?.estimatedAt?.toISOString()).toBe('2026-11-10T07:23:00.000Z');
  });

  it('Bruno pulado não vira âncora: Carla continua a partir de Ana, sem inventar hora', () => {
    const [, bruno, carla] = forecastStops(
      [stop(1, 'peguei', '2026-11-10T07:00:00Z'), stop(2, 'pulada'), stop(3, 'pendente')],
      start,
      end,
      15,
      15,
      2,
    );
    expect(bruno?.estimatedAt).toBeNull();
    expect(carla?.estimatedAt?.toISOString()).toBe('2026-11-10T07:30:00.000Z');
  });

  it('atraso quando a previsão corrigida passa do fim da janela em mais de 15 minutos', () => {
    const [, , carla] = forecastStops(
      [stop(1, 'peguei', '2026-11-10T07:00:00Z'), stop(2, 'peguei', '2026-11-10T08:01:00Z'), stop(3, 'pendente')],
      start,
      end,
      15,
      15,
      2,
    );
    expect(carla?.estimatedAt?.toISOString()).toBe('2026-11-10T08:16:00.000Z');
    expect(carla?.late).toBe(true);
  });

  it('aviso quando faltam 2 paradas ou menos', () => {
    const [ana, , carla] = forecastStops(
      [stop(1, 'pendente'), stop(2, 'pendente'), stop(3, 'pendente')],
      start,
      end,
      15,
      15,
      2,
    );
    expect(ana?.warn).toBe(false);
    expect(carla?.warn).toBe(true);
  });
});

describe('ordem sugerida (PET-191)', () => {
  const candidates = [
    { appointmentId: 'a', clientCreatedAt: new Date('2026-01-03T00:00:00Z') },
    { appointmentId: 'b', clientCreatedAt: new Date('2026-01-01T00:00:00Z') },
    { appointmentId: 'c', clientCreatedAt: new Date('2026-01-02T00:00:00Z') },
  ];

  it('sem histórico, a ordem de cadastro do cliente (mais antigo primeiro)', () => {
    expect(orderForRoute(candidates, null).map((c) => c.appointmentId)).toEqual(['b', 'c', 'a']);
  });

  it('com histórico, a ordem do último dia com rota manda; quem é novo entra depois', () => {
    expect(orderForRoute(candidates, ['a', 'b']).map((c) => c.appointmentId)).toEqual(['a', 'b', 'c']);
  });
});

describe('endereço de busca (PET-191)', () => {
  it('o endereço do pet vale sobre o do tutor; vazio usa o do tutor', () => {
    expect(resolveAddress('Rua do Pet, 1', 'Rua do Tutor, 2')).toBe('Rua do Pet, 1');
    expect(resolveAddress('', 'Rua do Tutor, 2')).toBe('Rua do Tutor, 2');
    expect(resolveAddress(null, 'Rua do Tutor, 2')).toBe('Rua do Tutor, 2');
  });
});

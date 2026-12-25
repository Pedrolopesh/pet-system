import { describe, expect, it } from 'vitest';

import { DEFAULT_ROOMS, moveRoomSchema, plantaConfigSchema, STAY_KINDS } from './planta.js';

describe('planta do dia (PET-122)', () => {
  it('o modelo pronto tem pátio, turmas, banho, hotel, recepção e consultório e passa na validação', () => {
    expect(DEFAULT_ROOMS.map((r) => r.name)).toEqual([
      'Pátio',
      'Pequenos',
      'Filhotes',
      'Banho',
      'Hotel',
      'Recepção',
      'Consultório',
    ]);
    expect(plantaConfigSchema.safeParse({ rooms: DEFAULT_ROOMS }).success).toBe(true);
  });

  it('toda turma tem um cômodo padrão no modelo pronto', () => {
    const cobertas = DEFAULT_ROOMS.flatMap((r) => r.turmas);
    expect([...cobertas].sort()).toEqual(['filhotes', 'grandes', 'medios', 'pequenos']);
  });

  it('só pátio, turma, banho e hotel recebem pets', () => {
    expect([...STAY_KINDS].sort()).toEqual(['banho', 'hotel', 'patio', 'turma']);
  });

  it('recusa lista vazia, nome ou chave repetidos, lugares fora da faixa e tipo desconhecido', () => {
    const room = { key: 'a', name: 'A', kind: 'patio', capacity: 5, turmas: [] };
    expect(plantaConfigSchema.safeParse({ rooms: [] }).success).toBe(false);
    expect(plantaConfigSchema.safeParse({ rooms: [room, { ...room, name: 'a', key: 'b' }] }).success).toBe(false);
    expect(plantaConfigSchema.safeParse({ rooms: [room, { ...room, name: 'B' }] }).success).toBe(false);
    expect(plantaConfigSchema.safeParse({ rooms: [{ ...room, capacity: 61 }] }).success).toBe(false);
    expect(plantaConfigSchema.safeParse({ rooms: [{ ...room, kind: 'sotao' }] }).success).toBe(false);
    expect(plantaConfigSchema.safeParse({ rooms: [{ ...room, capacity: null }] }).success).toBe(true);
  });

  it('limita a 12 cômodos', () => {
    const rooms = Array.from({ length: 13 }, (_, i) => ({
      key: `c${i}`,
      name: `C${i}`,
      kind: 'turma',
      capacity: 1,
      turmas: [],
    }));
    expect(plantaConfigSchema.safeParse({ rooms }).success).toBe(false);
    expect(plantaConfigSchema.safeParse({ rooms: rooms.slice(0, 12) }).success).toBe(true);
  });

  it('mover aceita uma chave válida ou null (volta ao padrão)', () => {
    expect(moveRoomSchema.safeParse({ roomKey: 'patio' }).success).toBe(true);
    expect(moveRoomSchema.safeParse({ roomKey: null }).success).toBe(true);
    expect(moveRoomSchema.safeParse({ roomKey: 'Pátio!' }).success).toBe(false);
  });
});

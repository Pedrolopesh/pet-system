import { z } from 'zod';

import { type TurmaId,TURMAS } from './turmas.js';

/**
 * Planta do dia (PET-122): os cômodos da creche e onde cada pet está. A creche parte de um
 * modelo pronto (pátio, turmas, banho, hotel, recepção, consultório) e troca nome, lugares e
 * quais turmas ficam em cada cômodo. Sem configuração salva, vale o modelo.
 */

export const ROOM_KINDS = ['patio', 'turma', 'banho', 'hotel', 'recepcao', 'consultorio'] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

export const ROOM_KIND_LABEL: Record<RoomKind, string> = {
  patio: 'Pátio',
  turma: 'Sala de turma',
  banho: 'Banho',
  hotel: 'Hotel',
  recepcao: 'Recepção',
  consultorio: 'Consultório',
};

/** Cômodos onde o pet fica de verdade (têm lugares). Recepção e consultório só passam. */
export const STAY_KINDS: readonly RoomKind[] = ['patio', 'turma', 'banho', 'hotel'];

export const MAX_ROOMS = 12;
export const MAX_ROOM_SLOTS = 60;

export type PlantaRoom = {
  /** Identificador estável (a-z, 0-9 e hífen); a visita guarda esta chave. */
  key: string;
  name: string;
  kind: RoomKind;
  /** Lugares do cômodo; null = sem número (o hotel usa as vagas de hospedagem). */
  capacity: number | null;
  /** Turmas que ficam aqui quando ninguém moveu o pet (só pátio e sala de turma). */
  turmas: TurmaId[];
};

/** Modelo pronto, valor de partida recomendado. */
export const DEFAULT_ROOMS: PlantaRoom[] = [
  { key: 'patio', name: 'Pátio', kind: 'patio', capacity: 12, turmas: ['medios', 'grandes'] },
  { key: 'pequenos', name: 'Pequenos', kind: 'turma', capacity: 8, turmas: ['pequenos'] },
  { key: 'filhotes', name: 'Filhotes', kind: 'turma', capacity: 5, turmas: ['filhotes'] },
  { key: 'banho', name: 'Banho', kind: 'banho', capacity: 2, turmas: [] },
  { key: 'hotel', name: 'Hotel', kind: 'hotel', capacity: null, turmas: [] },
  { key: 'recepcao', name: 'Recepção', kind: 'recepcao', capacity: null, turmas: [] },
  { key: 'consultorio', name: 'Consultório', kind: 'consultorio', capacity: null, turmas: [] },
];

const KEY = /^[a-z0-9-]{1,30}$/;

const roomSchema = z.object({
  key: z.string().regex(KEY, 'chave inválida'),
  name: z.string().trim().min(1, 'dê um nome ao cômodo').max(30),
  kind: z.enum(ROOM_KINDS),
  capacity: z.number().int().min(0).max(MAX_ROOM_SLOTS).nullable(),
  turmas: z.array(z.enum(TURMAS)).max(TURMAS.length),
});

export const plantaConfigSchema = z
  .object({ rooms: z.array(roomSchema).min(1).max(MAX_ROOMS) })
  .refine((c) => new Set(c.rooms.map((r) => r.key)).size === c.rooms.length, {
    message: 'dois cômodos com a mesma chave',
  })
  .refine((c) => new Set(c.rooms.map((r) => r.name.toLowerCase())).size === c.rooms.length, {
    message: 'dois cômodos com o mesmo nome',
  });
export type PlantaConfigInput = z.input<typeof plantaConfigSchema>;

/** Configuração em uso: `custom` false = modelo pronto. */
export type PlantaConfig = { rooms: PlantaRoom[]; custom: boolean };

export const moveRoomSchema = z.object({ roomKey: z.string().regex(KEY).nullable() });
export type MoveRoomInput = z.input<typeof moveRoomSchema>;

/** Resposta de mover o pet de cômodo. */
export type MoveRoomResult = { appointmentId: string; roomKey: string | null };

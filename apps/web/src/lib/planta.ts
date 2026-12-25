import { DEFAULT_ROOMS, STAY_KINDS, type Hoje, type HojePet, type PlantaRoom } from "@petsystem/contracts";

/**
 * Planta do dia (PET-122): põe os pets do quadro nos cômodos. É só outra vista dos mesmos pets:
 * quem está na casa, pronto ou na porta aparece aqui; quem ainda vem fica na faixa "A caminho".
 */

export type RoomView = {
  room: PlantaRoom;
  pets: HojePet[];
  /** Lugares do cômodo (null = sem número). */
  capacity: number | null;
  /** Lugares guardados para quem vem ou está na recepção (a caminho, na porta, pronto), com a situação escrita. */
  reserved: { pet: HojePet; text: string }[];
  /** Lugares livres de verdade, já sem os guardados (null = sem número); nunca negativo. */
  free: number | null;
  /** Quantos pets passam do número de lugares. */
  over: number;
};

export type Planta = {
  rooms: RoomView[];
  /** Prontos para sair e na porta: vão na recepção; sem recepção na planta, aparecem numa faixa à parte. */
  prontos: HojePet[];
  porta: HojePet[];
  /** Na casa sem cômodo que sirva (sem turma ou sem cômodo para a turma): a equipe toca e escolhe. */
  soltos: HojePet[];
};

const stays = (r: PlantaRoom) => STAY_KINDS.includes(r.kind);

/** Cômodo onde o pet está agora: o que a equipe escolheu; senão o padrão da turma ou do serviço. */
export function roomOf(p: HojePet, rooms: PlantaRoom[]): PlantaRoom | null {
  const chosen = p.roomKey ? rooms.find((r) => r.key === p.roomKey && stays(r)) : null;
  if (chosen) return chosen;
  if (p.line === "hospedagem") return rooms.find((r) => r.kind === "hotel") ?? null;
  if (p.line === "banho") return rooms.find((r) => r.kind === "banho") ?? null;
  if (!p.turma) return null;
  return rooms.find((r) => (r.kind === "patio" || r.kind === "turma") && r.turmas.includes(p.turma!)) ?? null;
}

export function buildPlanta(data: Hoje, porta: HojePet[]): Planta {
  const rooms = data.planta?.rooms?.length ? data.planta.rooms : DEFAULT_ROOMS;
  const views = new Map<string, HojePet[]>(rooms.map((r) => [r.key, []]));
  const soltos: HojePet[] = [];
  for (const p of data.present) {
    const r = roomOf(p, rooms);
    if (r) views.get(r.key)!.push(p);
    else soltos.push(p);
  }
  const guarded = new Map<string, { pet: HojePet; text: string }[]>(rooms.map((r) => [r.key, []]));
  const guard = (p: HojePet, text: string) => {
    const r = roomOf(p, rooms);
    if (r) guarded.get(r.key)!.push({ pet: p, text });
  };
  for (const p of data.arrivals) guard(p, porta.includes(p) ? "na porta" : `chega ${p.time.replace(":", "h")}`);
  for (const p of data.ready) guard(p, "na recepção");
  return {
    rooms: rooms.map((room) => {
      const pets = views.get(room.key)!;
      const reserved = guarded.get(room.key)!;
      const capacity = room.capacity ?? (room.kind === "hotel" ? data.boardingSlots.limit : null);
      return {
        room,
        pets,
        capacity,
        reserved,
        free: capacity === null ? null : Math.max(0, capacity - pets.length - reserved.length),
        over: capacity === null ? 0 : Math.max(0, pets.length - capacity),
      };
    }),
    prontos: data.ready,
    porta,
    soltos,
  };
}

/** "7 de 12 lugares" / "2 de 6" / "3 pets" (sem número). */
export function countText(v: RoomView): string {
  if (v.capacity === null) return `${v.pets.length} ${v.pets.length === 1 ? "pet" : "pets"}`;
  return `${v.pets.length} de ${v.capacity}${v.room.kind === "hotel" || v.room.kind === "banho" ? "" : " lugares"}`;
}

/** Soma dos pets que a planta mostra: bate com as colunas Na casa, Pronto e Na porta do quadro. */
export function plantaTotal(p: Planta): number {
  return p.rooms.reduce((n, r) => n + r.pets.length, 0) + p.prontos.length + p.porta.length + p.soltos.length;
}

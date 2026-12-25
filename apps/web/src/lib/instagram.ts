import { fold } from "@/lib/search";
import type { Client, InstagramQueueItem } from "@petsystem/contracts";

export type PetOption = { id: string; name: string; tutor: string };

/** Todos os pets da creche, com o nome do tutor (para a busca na hora de marcar). */
export const petOptions = (clients: Client[]): PetOption[] =>
  clients.flatMap((c) => c.pets.map((p) => ({ id: p.id, name: p.name, tutor: c.name })));

/** Busca por nome do pet ou do tutor (vazio mostra tudo). */
export const filterPets = (pets: PetOption[], query: string): PetOption[] => {
  const q = fold(query);
  return q ? pets.filter((p) => fold(`${p.name} ${p.tutor}`).includes(q)) : pets;
};

/** Quantos itens da fila estão parados há mais de 2h (o alerta da tela). */
export const staleCount = (queue: InstagramQueueItem[]): number => queue.filter((i) => i.stale).length;

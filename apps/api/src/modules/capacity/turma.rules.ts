import {
  type CapacityConflict,
  type PetSize,
  type ShopRules,
  TURMA_LABEL,
  type TurmaId,
  turmaOf,
} from '@petsystem/contracts';

/** Pet como a regra da turma lê. */
export type TurmaPet = {
  birthDate: Date | null;
  weightKg: number | null;
  size: PetSize | null;
};

const isoDay = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** A turma do pet nas faixas da creche (idade, peso e porte escolhido à mão). */
export const turmaFor = (pet: TurmaPet, today: string, rules: ShopRules): TurmaId | null =>
  turmaOf({ birthDate: isoDay(pet.birthDate), weightKg: pet.weightKg, size: pet.size }, today, rules);

const LIMIT_OF: Record<TurmaId, keyof ShopRules> = {
  filhotes: 'turmaSlotsFilhotes',
  pequenos: 'turmaSlotsPequenos',
  medios: 'turmaSlotsMedios',
  grandes: 'turmaSlotsGrandes',
};

/** Lotação de uma turma; sem número definido, não limita nada. */
export const turmaLimit = (rules: ShopRules, turma: TurmaId): number | null =>
  rules[LIMIT_OF[turma]] as number | null;

/**
 * Dias em que a turma do pet da reserva estoura a lotação. `usedOn` conta, por dia, quem já está
 * na mesma turma; o dia que a reserva usa duas vezes conta uma vaga só. Sem limite, não bloqueia.
 */
export function turmaConflicts(
  turma: TurmaId | null,
  limit: number | null,
  daycareDays: readonly string[],
  usedOn: (day: string) => number,
): CapacityConflict[] {
  if (!turma || limit === null) return [];
  const out: CapacityConflict[] = [];
  for (const day of new Set(daycareDays)) {
    const next = usedOn(day) + 1;
    if (next > limit)
      out.push({
        kind: 'creche',
        day,
        used: next,
        limit,
        label: `${TURMA_LABEL[turma]} ${next}/${limit}`,
        turma,
      });
  }
  return out;
}

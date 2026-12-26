import { z } from 'zod';

/**
 * Turmas da creche (PET-120): Filhotes, Pequenos, Médios e Grandes, pelo porte e a idade do pet.
 * Sem porte nem idade que decidam, o pet fica "sem turma" e a equipe corrige na tela.
 */

export const TURMAS = ['filhotes', 'pequenos', 'medios', 'grandes'] as const;
export type TurmaId = (typeof TURMAS)[number];

export const TURMA_LABEL: Record<TurmaId, string> = {
  filhotes: 'Filhotes',
  pequenos: 'Pequenos',
  medios: 'Médios',
  grandes: 'Grandes',
};

/** Porte escolhido à mão na ficha do pet; vale mais que peso e idade. */
export const PET_SIZES = ['filhote', 'pequeno', 'medio', 'grande'] as const;
export type PetSize = (typeof PET_SIZES)[number];

export const SIZE_TURMA: Record<PetSize, TurmaId> = {
  filhote: 'filhotes',
  pequeno: 'pequenos',
  medio: 'medios',
  grande: 'grandes',
};

/** Valores de partida (recomendação); a creche troca em Regras da creche. */
export const TURMA_DEFAULTS = { puppyMaxMonths: 12, smallMaxKg: 10, mediumMaxKg: 20 } as const;

export type TurmaBands = { puppyMaxMonths: number; smallMaxKg: number; mediumMaxKg: number };

/** Idade em meses completos entre duas datas AAAA-MM-DD; null sem nascimento ou nascimento no futuro. */
export function ageInMonths(birth: string | null, today: string): number | null {
  if (!birth) return null;
  let months =
    (Number(today.slice(0, 4)) - Number(birth.slice(0, 4))) * 12 +
    (Number(today.slice(5, 7)) - Number(birth.slice(5, 7)));
  if (Number(today.slice(8, 10)) < Number(birth.slice(8, 10))) months -= 1;
  return months < 0 ? null : months;
}

/**
 * A turma do pet: o porte escolhido à mão manda; depois a idade (filhote até `puppyMaxMonths`);
 * depois o peso (pequeno até `smallMaxKg`, médio até `mediumMaxKg`, grande acima). Sem nada disso, null.
 */
export function turmaOf(
  pet: { birthDate: string | null; weightKg: number | null; size: PetSize | null },
  today: string,
  bands: TurmaBands = TURMA_DEFAULTS,
): TurmaId | null {
  if (pet.size) return SIZE_TURMA[pet.size];
  const months = ageInMonths(pet.birthDate, today);
  if (months !== null && months <= bands.puppyMaxMonths) return 'filhotes';
  if (pet.weightKg === null) return null;
  if (pet.weightKg <= bands.smallMaxKg) return 'pequenos';
  if (pet.weightKg <= bands.mediumMaxKg) return 'medios';
  return 'grandes';
}

export const petSizeSchema = z
  .object({
    weightKg: z.number().min(0.1).max(150).nullable().optional(),
    size: z.enum(PET_SIZES).nullable().optional(),
  })
  .refine((b) => b.weightKg !== undefined || b.size !== undefined, {
    message: 'informe o peso ou a turma',
  });
export type PetSizeInput = z.input<typeof petSizeSchema>;

/** Pet de um lugar do dia; espécie e raça escolhem a ilustração. */
export type TurmaPet = { petId: string; petName: string; species?: 'cao' | 'gato' | 'outro'; breed?: string };

/** Uma turma na tela: quantos pets hoje, o limite (null = sem número definido) e quem são. */
export type TurmaUsage = {
  turma: TurmaId;
  used: number;
  limit: number | null;
  pets: TurmaPet[];
};

/** Lugares do dia: creche por turma, pets sem turma e hotel. */
export type TurmasDay = {
  day: string;
  daycare: { used: number; limit: number | null };
  turmas: TurmaUsage[];
  /** Pets de creche do dia sem porte nem idade que decidam a turma. */
  semTurma: TurmaPet[];
  hotel: { used: number; limit: number | null; pets: TurmaPet[] };
};

export const turmasQuerySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/** Resposta da correção de peso ou turma do pet. */
export type PetSizeResult = { petId: string; turma: TurmaId | null };

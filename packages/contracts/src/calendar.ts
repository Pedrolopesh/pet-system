import { z } from 'zod';

/**
 * Calendário compartilhado da creche (PET-43): dias sem creche, dias sem transporte e eventos.
 * A equipe (dono e gerente) cadastra; o tutor só lê pelo portal. As datas são dias da loja (AAAA-MM-DD).
 */
export const CALENDAR_KINDS = ['sem_creche', 'sem_transporte', 'evento'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

/** Rótulo fixo dos dois tipos fechados; o evento usa o título que a creche escreveu. */
export const CALENDAR_FIXED_LABELS = {
  sem_creche: 'Dia sem creche',
  sem_transporte: 'Dia sem transporte',
} as const;

const isRealDay = (v: string): boolean => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const dayField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a data no formato AAAA-MM-DD')
  .refine(isRealDay, 'Data inválida');

/** Cria ou altera um item. `endDay` vazio = data única. Só o evento exige título e aceita descrição. */
export const calendarItemSchema = z
  .object({
    kind: z.enum(CALENDAR_KINDS),
    startDay: dayField,
    endDay: dayField.nullish(),
    title: z.string().trim().max(80).nullish(),
    description: z.string().trim().max(500).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.endDay && v.endDay < v.startDay) {
      ctx.addIssue({ code: 'custom', path: ['endDay'], message: 'O fim não pode ser antes do início' });
    }
    if (v.kind === 'evento' && !v.title) {
      ctx.addIssue({ code: 'custom', path: ['title'], message: 'Dê um título ao evento' });
    }
  })
  .transform((v) => ({
    kind: v.kind,
    startDay: v.startDay,
    endDay: v.endDay && v.endDay !== v.startDay ? v.endDay : null,
    title: v.kind === 'evento' ? (v.title ?? '') : null,
    description: v.kind === 'evento' && v.description ? v.description : null,
  }));
export type CalendarItemInput = z.input<typeof calendarItemSchema>;

export type CalendarItem = {
  id: string;
  kind: CalendarKind;
  startDay: string;
  /** Null = item de um dia só. */
  endDay: string | null;
  /** Rótulo para mostrar: o título do evento ou o texto fixo do tipo. */
  title: string;
  description: string | null;
};

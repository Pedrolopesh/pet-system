import { z } from 'zod';

/** Aviso de vacina por e-mail ao tutor (PET-10): liga, antecedência e repetição, por creche. */
export type VaccineReminderSettings = {
  enabled: boolean;
  /** Quantos dias antes do reforço o tutor começa a ser avisado. */
  daysBefore: number;
  /** De quantos em quantos dias o aviso se repete até a vacina ser aplicada. */
  repeatDays: number;
};

/** Começa desligado. */
export const DEFAULT_VACCINE_REMINDER: Readonly<VaccineReminderSettings> = {
  enabled: false,
  daysBefore: 30,
  repeatDays: 7,
};

export const VACCINE_REMINDER_RANGES = {
  daysBefore: { min: 1, max: 365 },
  repeatDays: { min: 1, max: 90 },
} as const;

const range = (field: keyof typeof VACCINE_REMINDER_RANGES) =>
  z.number().int().min(VACCINE_REMINDER_RANGES[field].min).max(VACCINE_REMINDER_RANGES[field].max);

/** Edição: o que não vier fica como está. */
export const vaccineReminderSchema = z
  .object({
    enabled: z.boolean(),
    daysBefore: range('daysBefore'),
    repeatDays: range('repeatDays'),
  })
  .partial();
export type VaccineReminderInput = z.infer<typeof vaccineReminderSchema>;

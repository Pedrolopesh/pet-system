/** Textos do bloco "Avisos de vacina" (PET-10), todos num lugar só. */
export const VACCINE_REMINDER_TEXTS = {
  title: "Avisos de vacina",
  subtitle: "E-mail ao tutor antes do reforço, no máximo um por dia.",
  toggle: "Avisar tutores por e-mail",
  on: "Ligado",
  off: "Desligado",
  daysBefore: "Avisar quantos dias antes",
  repeatDays: "Repetir a cada quantos dias",
  repeatHint: "Repete até a vacina ser registrada na carteira.",
  save: "Salvar",
  saved: "Avisos de vacina salvos.",
  loadError: "Não foi possível carregar os avisos de vacina agora.",
  readOnly: "Na demonstração o aviso fica desligado.",
  invalid: (min: number, max: number) => `Use um número inteiro de ${min} a ${max}.`,
} as const;

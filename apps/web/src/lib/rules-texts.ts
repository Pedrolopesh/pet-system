import type { ShopRules } from "@petsystem/contracts";

/** Textos do bloco "Configuração de regras" (PET-41), todos num lugar só. */
export const RULES_TEXTS = {
  title: "Configuração de regras",
  subtitle: "Quantos pets cabem e até onde a creche aceita encaixar.",
  intro: "O número que já aparece é o atual. Mantenha ou troque e confira o resumo antes de salvar.",
  defaultTag: "Padrão da plataforma",
  changedTag: (before: number) => `Alterado · era ${before}`,
  summaryTitle: "Resumo antes de salvar",
  save: "Salvar regras",
  saving: "Salvando...",
  keep: "Manter como está",
  saved: "Regras salvas.",
  loadError: "Não foi possível carregar as regras agora.",
  readOnly: "Na demonstração as regras só podem ser lidas.",
  invalid: (min: number, max: number) => `Use um número inteiro de ${min} a ${max}.`,
} as const;

export type RuleField = keyof ShopRules;

export const RULE_QUESTIONS: Record<RuleField, { question: string; label: string; hint?: string }> = {
  daycareSlots: { question: "Quantos pets cabem na creche por dia?", label: "Vagas por dia" },
  boardingSlots: { question: "Quantos pets cabem no hotel por noite?", label: "Vagas por noite" },
  vanSeats: { question: "Quantos pets cabem na van por dia?", label: "Lugares por dia" },
  overbookPercent: {
    question: "Até quantos % acima do limite pode encaixar?",
    label: "Encaixe até (%)",
    hint: "100 = não aceita encaixe. 110 = até 10% acima do limite.",
  },
};

export const RULE_FIELDS: RuleField[] = ["daycareSlots", "boardingSlots", "vanSeats", "overbookPercent"];

export const summaryLines = {
  daycare: (slots: number, ceiling: number) =>
    `Creche ${slots} ${slots === 1 ? "vaga" : "vagas"}, encaixe até ${ceiling}`,
  boarding: (slots: number, ceiling: number) =>
    `Hotel ${slots} ${slots === 1 ? "vaga" : "vagas"}, encaixe até ${ceiling}`,
  van: (seats: number) => `Van ${seats} ${seats === 1 ? "lugar" : "lugares"}, sem encaixe`,
};

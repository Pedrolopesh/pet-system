import type { ShopRules } from "@petsystem/contracts";

/** Textos do bloco "Configuração de regras" (PET-41), todos num lugar só. */
export const RULES_TEXTS = {
  title: "Configuração de regras",
  crecheTitle: "Regras da creche",
  crecheSubtitle: "Vagas, encaixe, quem confirma pedidos, prazo para responder e dias com van.",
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

export type RuleField = Extract<keyof ShopRules, "daycareSlots" | "boardingSlots" | "vanSeats" | "overbookPercent">;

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

/** Regras de reserva da creche (PET-76), na mesma seção. */
export const BOOKING_TEXTS = {
  attendantQuestion: "Quem confirma pedidos de reserva?",
  attendantLabel: "O atendente também confirma",
  attendantHint: "Dono e gerente sempre podem.",
  hoursQuestion: "Em quanto tempo responder um pedido?",
  hoursLabel: "Prazo em horas",
  hoursHint: "Pedido fora do prazo fica em destaque na fila. Vazio = sem prazo.",
  daysQuestion: "Em quais dias tem van?",
  daysHint: "Vale para toda semana. A exceção de uma data continua mandando.",
  closedQuestion: "Em quais dias a creche fica fechada?",
  closedHint: "Domingo vem fechado. Vale para toda semana; o calendário continua fechando datas avulsas.",
  overbookQuestion: "Encaixar em dia lotado pela Agenda de vagas?",
  overbookLabel: "Permitir o encaixe na Agenda de vagas",
  overbookHint: "Dono e gerente confirmam. Desligado: só lista de espera.",
  blockQuestion: "Pet com vacina vencida na entrada?",
  blockLabel: "Não receber enquanto a carteira estiver vencida",
  blockHint: "Desligado (recomendado): recebe, mas a equipe precisa registrar o motivo.",
  suggested: "Já preenchemos uma sugestão: ela só vale depois de salvar.",
} as const;

export const WEEKDAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export const bookingSummary = {
  overbook: (on: boolean) => (on ? "Encaixe na Agenda de vagas ligado" : "Agenda de vagas só com lista de espera"),
  block: (on: boolean) => (on ? "Vacina vencida: não recebe" : "Vacina vencida: recebe com o motivo registrado"),
  attendant: (can: boolean) => (can ? "Dono, gerente e atendente confirmam" : "Só dono e gerente confirmam"),
  hours: (h: number | null) => (h === null ? "Pedidos sem prazo de resposta" : `Responder em até ${h} h`),
  days: (days: number[]) =>
    days.length ? `Van: ${days.map((d) => WEEKDAY_NAMES[d]).join(", ")}` : "Nenhum dia com van",
};

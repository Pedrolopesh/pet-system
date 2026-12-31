import { z } from 'zod';

/**
 * Atendimento com agente de IA no portal do tutor (PET-36). O agente só responde dúvidas sobre
 * horários, vacinas e serviços, com os dados do próprio tutor; nunca agenda, cancela nem edita.
 */

/** Pergunta do tutor ao agente: de 1 a 1000 caracteres. */
export const assistantMessageSchema = z.object({
  body: z.string().trim().min(1, 'escreva a pergunta').max(1000, 'use até 1000 caracteres'),
});
export type AssistantMessageInput = z.infer<typeof assistantMessageSchema>;

/** Blocos de dado que podem ir ao provedor. E-mail e telefone não existem na lista: nunca saem. */
export const ASSISTANT_CONTEXT_FIELDS = ['pets', 'vaccines', 'upcoming', 'services', 'hours'] as const;
export type AssistantContextField = (typeof ASSISTANT_CONTEXT_FIELDS)[number];

export const ASSISTANT_ERROR_TEXT =
  'Não consegui responder agora. Tente de novo em instantes ou use a aba "Fale com a creche".';

export type AssistantMessage = {
  id: string;
  role: 'tutor' | 'assistente';
  body: string;
  createdAt: string;
};

/** O histórico do tutor com o agente, do mais antigo para o mais novo. */
export type AssistantThread = {
  messages: AssistantMessage[];
  /** Falso quando a instalação não tem chave do provedor: o portal nem oferece o assistente. */
  available?: boolean;
};

/**
 * Tetos de uso do agente por tutor (custo na API paga). Valores de partida: 3 perguntas por minuto
 * e 40 por dia (fuso da loja). Ficam no código até haver número real de uso.
 */
export const ASSISTANT_LIMITS = { perMinute: 3, perDay: 40 } as const;

export const ASSISTANT_LIMIT_TEXT = {
  busy: 'O assistente ainda está respondendo a sua pergunta anterior. Aguarde um instante.',
  minute: 'Muitas perguntas seguidas. Espere um minuto e tente de novo.',
  day: 'Você chegou ao limite de perguntas de hoje. Amanhã o assistente volta, ou use a aba "Falar com a creche".',
} as const;

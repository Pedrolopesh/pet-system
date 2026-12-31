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
export type AssistantThread = { messages: AssistantMessage[] };

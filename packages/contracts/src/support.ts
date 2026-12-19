import { z } from 'zod';

/**
 * Atendimento "Fale com a creche" (PET-14). O tutor conversa pelo portal; o agente responde o que
 * lê do cadastro da própria creche e o resto vai para a fila do gestor com um acuse fixo.
 */

/** Canais da conversa: o portal (V1) e, depois, e-mail (PET-14b) e WhatsApp (entrega 3). */
export const SUPPORT_CHANNELS = ['portal', 'email', 'whatsapp'] as const;
export const supportChannelSchema = z.enum(SUPPORT_CHANNELS);
export type SupportChannel = z.infer<typeof supportChannelSchema>;

/** Quem escreveu a mensagem. */
export const SUPPORT_SENDERS = ['tutor', 'agente', 'creche'] as const;
export type SupportSender = (typeof SUPPORT_SENDERS)[number];

/**
 * Teto padrão de mensagens respondidas pelo agente. Sugestão de refinamento: os números finais
 * saem do uso real da CTD; na V1 ficam no código, sem tela de configuração.
 */
export const AGENT_REPLY_LIMITS = { perTutorPerDay: 5, perShopPerDay: 60 } as const;

/** Acuse fixo quando o agente não responde (sem chave, teto batido, dúvida fora do cadastro). */
export const SUPPORT_ACK_TEXT = 'Recebi, a creche responde em breve.';

/** Mensagem que o tutor manda na aba "Fale com a creche". */
export const tutorSupportMessageSchema = z.object({
  body: z.string().trim().min(1, 'escreva a mensagem').max(1000),
});
export type TutorSupportMessageInput = z.infer<typeof tutorSupportMessageSchema>;

export type SupportMessage = {
  id: string;
  sender: SupportSender;
  body: string;
  createdAt: string;
  /** true quando espera a resposta da creche (a mensagem está na fila do gestor). */
  needsReply: boolean;
};

/** A conversa do tutor com a creche, do jeito que o portal mostra. */
export type TutorConversation = {
  id: string;
  channel: SupportChannel;
  messages: SupportMessage[];
};

/** Resposta que o dono ou o gerente manda na conversa. */
export const supportReplySchema = z.object({
  body: z.string().trim().min(1, 'escreva a resposta').max(2000),
});
export type SupportReplyInput = z.infer<typeof supportReplySchema>;

/** Uma conversa na fila/caixa de entrada do gestor (painel da creche). */
export type SupportConversation = {
  id: string;
  channel: SupportChannel;
  clientName: string | null;
  tutorEmail: string;
  lastMessageAt: string;
  /** Quantas mensagens dela esperam resposta da creche. */
  pending: number;
  lastMessage: { sender: SupportSender; body: string; createdAt: string } | null;
};

/** A conversa aberta no painel, com todas as mensagens. */
export type SupportThread = SupportConversation & { messages: SupportMessage[] };
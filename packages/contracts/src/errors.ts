import { z } from 'zod';

/** Códigos de erro devolvidos pela API. O app escolhe a mensagem pelo código. */
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  /** Já foram gerados 3 códigos de motorista para o telefone nos últimos 15 minutos. */
  CODE_LIMIT: 'CODE_LIMIT',
  /** E-mail ou senha errados (mesma resposta para os dois, para não revelar contas). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  /** Estoque insuficiente para fechar a venda. */
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  /** Produto desativado ou de outra loja no carrinho. */
  PRODUCT_UNAVAILABLE: 'PRODUCT_UNAVAILABLE',
  /** Desconto maior que o subtotal. */
  INVALID_DISCOUNT: 'INVALID_DISCOUNT',
  /** A conta de demonstração não pode trocar e-mail nem senha. */
  DEMO_READ_ONLY: 'DEMO_READ_ONLY',
  /** O profissional já tem atendimento nesse horário. */
  SLOT_TAKEN: 'SLOT_TAKEN',
  /** Sem vaga de creche ou hospedagem no dia (details.conflicts traz o aviso, ex.: "21/20"). */
  CAPACITY_FULL: 'CAPACITY_FULL',
  /** Sem lugar no transporte do dia. */
  TRANSPORT_FULL: 'TRANSPORT_FULL',
  /** Já existe exceção de vagas para esse dia. */
  EXCEPTION_EXISTS: 'EXCEPTION_EXISTS',
  /** Mudança de status fora do fluxo (ex.: concluído → agendado). */
  INVALID_STATUS: 'INVALID_STATUS',
  /** A parada já foi marcada (peguei, entreguei ou pulada): a primeira marcação vale. */
  STOP_ALREADY_MARKED: 'STOP_ALREADY_MARKED',
  /** O plano atual não permite (limite de usuários, profissionais ou recurso do Pro). */
  PLAN_LIMIT: 'PLAN_LIMIT',
  /** Convite inválido, expirado ou já usado. */
  INVALID_INVITE: 'INVALID_INVITE',
  /** Registro do prontuário fora da janela de correção. */
  RECORD_LOCKED: 'RECORD_LOCKED',
  /** Código do portal do tutor errado, vencido ou com tentativas esgotadas. */
  INVALID_CODE: 'INVALID_CODE',
  /** Agendamento online desligado ou loja inexistente. */
  BOOKING_DISABLED: 'BOOKING_DISABLED',
  /** Fora do prazo da loja (antecedência para agendar ou cancelar). */
  TOO_LATE: 'TOO_LATE',
  SLUG_TAKEN: 'SLUG_TAKEN',
  /** A ação exige confirmação (apagar um cliente com conversas no atendimento). */
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  /** Imagem da marca recusada: maior que 30 MB ou fora de JPG, PNG e WebP. */
  INVALID_IMAGE: 'INVALID_IMAGE',
  /** O armazenamento de imagens (R2) não respondeu ou não está configurado. */
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  /** O agente de IA do portal não respondeu (provedor fora do ar ou sem chave). */
  ASSISTANT_UNAVAILABLE: 'ASSISTANT_UNAVAILABLE',
  /** Push do app do tutor desligado: sem chave VAPID configurada. */
  PUSH_UNAVAILABLE: 'PUSH_UNAVAILABLE',
  /** Mídia do diário recusada: tipo, tamanho ou quantidade fora do limite da creche. */
  INVALID_MEDIA: 'INVALID_MEDIA',
  /** O dia passa do limite semanal do mensal: só entra como diária avulsa, se for aceita. */
  WEEKLY_LIMIT: 'WEEKLY_LIMIT',
  /** Transcrição de áudio sem chave no servidor (PET-234) ou texto que não existe para corrigir. */
  TRANSCRIPTION_UNAVAILABLE: 'TRANSCRIPTION_UNAVAILABLE',
  DIARY_OPTION_OFF: 'DIARY_OPTION_OFF',
  DIARY_CONFIG_NOT_REVIEWED: 'DIARY_CONFIG_NOT_REVIEWED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/** Formato padrão de erro: { code, message, requestId }. Nunca inclui dados sensíveis. */
export const apiErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  requestId: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

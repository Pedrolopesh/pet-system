import { ApiError } from "@/lib/http";

const BY_CODE: Record<string, string> = {
  INVALID_CREDENTIALS: "E-mail ou senha incorretos.",
  EMAIL_TAKEN: "Este e-mail já tem uma conta. Tente entrar.",
  RATE_LIMITED: "Muitas tentativas. Espere um minuto e tente de novo.",
  UNAUTHORIZED: "Sua sessão expirou. Entre de novo.",
  NOT_FOUND: "Não encontramos esse registro. Ele pode ter sido removido.",
  PRODUCT_UNAVAILABLE: "Um produto do carrinho não está mais disponível.",
  INVALID_DISCOUNT: "O desconto não pode ser maior que o subtotal.",
  INVALID_CODE: "Código inválido ou vencido. Peça um novo.",
  BOOKING_DISABLED: "Esta loja não está com agendamento online no momento.",
  SLUG_TAKEN: "Esse endereço já está em uso por outra loja.",
  INVALID_INVITE: "Este convite é inválido, expirou ou já foi usado. Peça um novo link.",
  FORBIDDEN: "Seu perfil não tem permissão para isso. Fale com o dono da loja.",
  DEMO_READ_ONLY: "Na loja de demonstração isso fica desligado.",
  STORAGE_UNAVAILABLE: "Não foi possível guardar o arquivo agora. Tente de novo em alguns minutos.",
};

/** Mensagem para a pessoa a partir de qualquer erro (código da API primeiro, texto genérico por último). */
export function friendly(error: unknown): string {
  if (error instanceof ApiError) {
    if (
      [
        "OUT_OF_STOCK",
        "SLOT_TAKEN",
        "INVALID_STATUS",
        "PLAN_LIMIT",
        "WEEKLY_LIMIT",
        "RECORD_LOCKED",
        "TOO_LATE",
        "INVALID_IMAGE",
        "INVALID_MEDIA",
      ].includes(error.code)
    )
      return error.message.endsWith(".") ? error.message : `${error.message}.`;
    if (error.code === "OUT_OF_STOCK") return error.message.endsWith(".") ? error.message : `${error.message}.`;
    if (error.code === "VALIDATION_ERROR") {
      const issues = (error.details?.issues ?? []) as { path: string; message: string }[];
      return issues.length
        ? `Confira os campos: ${issues.map((i) => i.path || i.message).join(", ")}.`
        : error.message && error.message !== "Dados inválidos"
          ? error.message.endsWith(".") ? error.message : `${error.message}.`
          : "Algum dado não foi aceito. Revise o formulário e tente de novo.";
    }
    return BY_CODE[error.code] ?? error.message;
  }
  return "Algo deu errado. Tente de novo.";
}

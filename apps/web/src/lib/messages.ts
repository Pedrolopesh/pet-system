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

/** Nome de campo da API em português comum (nenhuma mensagem mostra "name" ou "endDay"). */
export const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  title: "Título",
  day: "Dia",
  dia: "Dia",
  endDay: "Até",
  startDay: "Dia",
  from: "De",
  to: "Até",
  description: "Descrição",
  text: "Texto",
  message: "Mensagem",
  subject: "Assunto",
  email: "E-mail",
  phone: "Telefone",
  password: "Senha",
  code: "Código",
  price: "Preço",
  cost: "Custo",
  stock: "Estoque",
  minStock: "Estoque mínimo",
  quantity: "Quantidade",
  days: "Dias",
  validityDays: "Validade",
  packageDays: "Diárias do pacote",
  capacity: "Limite",
  limit: "Limite",
  discount: "Desconto",
  payment: "Pagamento",
  clientId: "Cliente",
  petId: "Pet",
  employeeId: "Atendente",
  serviceId: "Serviço",
  productId: "Produto",
  items: "Itens",
  breed: "Raça",
  species: "Espécie",
  size: "Porte",
  weightKg: "Peso",
  birthDate: "Nascimento",
  startsAt: "Horário",
  endsAt: "Horário de término",
  scheduledAt: "Horário",
  arrivedAt: "Horário de chegada",
  departedAt: "Horário de saída",
  belongings: "Pertences",
  reason: "Motivo",
  note: "Observação",
  notes: "Observação",
  role: "Perfil",
  color: "Cor",
  brandColor: "Cor de ação",
  brandBarColor: "Cor da barra",
  brandAccentColor: "Cor de destaque",
  slug: "Endereço",
  token: "Código",
};

const ENGLISH = /^(invalid|too (small|big)|required|expected|string must|number must|unrecognized)/i;

/** "Confira Título e Até." ou a própria frase em português do contrato, sempre sem nome técnico. */
export function issuesText(issues: { path: string; message: string }[]): string {
  const own = issues.find((i) => i.message && !ENGLISH.test(i.message) && /[a-zà-ú]/i.test(i.message) && / /.test(i.message));
  if (own) return own.message.endsWith(".") ? own.message : `${own.message}.`;
  const names = [...new Set(issues.map((i) => FIELD_LABELS[(i.path.split(".").pop() ?? "").replace(/\[\d+\]/g, "")]).filter(Boolean))];
  return names.length ? `Confira ${names.length === 1 ? "o campo" : "os campos"}: ${names.join(", ")}.` : "Algum campo não foi aceito. Confira o que você preencheu.";
}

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
        "TRANSCRIPTION_UNAVAILABLE",
        "CODE_LIMIT",
      ].includes(error.code)
    )
      return error.message.endsWith(".") ? error.message : `${error.message}.`;
    if (error.code === "OUT_OF_STOCK") return error.message.endsWith(".") ? error.message : `${error.message}.`;
    if (error.code === "VALIDATION_ERROR") {
      const issues = (error.details?.issues ?? []) as { path: string; message: string }[];
      return issues.length
        ? issuesText(issues)
        : error.message && error.message !== "Dados inválidos"
          ? error.message.endsWith(".") ? error.message : `${error.message}.`
          : "Algum dado não foi aceito. Revise o formulário e tente de novo.";
    }
    return BY_CODE[error.code] ?? error.message;
  }
  return "Algo deu errado. Tente de novo.";
}

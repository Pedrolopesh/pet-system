import type { BillingType, Product, ServiceLine } from "@petsystem/contracts";
import { LABELS, MONTHLY_VALIDITY_DAYS } from "@petsystem/contracts";

/** Campos de cobrança do formulário de serviço, como a pessoa digita. */
export type BillingForm = {
  billingType: BillingType;
  serviceLine: ServiceLine;
  packageDays: string;
  validityDays: string;
  daysPerWeek: string;
};

export const EMPTY_BILLING: BillingForm = {
  billingType: "diaria",
  serviceLine: "creche",
  packageDays: "",
  validityDays: "",
  daysPerWeek: "",
};

/** Linha sugerida ao trocar a forma de cobrança (a pessoa pode mudar depois). */
export const LINE_FOR: Record<BillingType, ServiceLine> = {
  diaria: "creche",
  pacote: "creche",
  mensal: "creche",
  pernoite: "hospedagem",
  transporte: "transporte",
};

const intOrNull = (v: string): number | null => {
  const t = v.trim();
  return t === "" ? null : Number(t);
};

/**
 * Converte o formulário no que a API espera. Campos que não valem para a forma de cobrança vão
 * vazios (null), para a edição limpar o que sobrou de outra forma.
 */
export function billingPayload(f: BillingForm) {
  return {
    billingType: f.billingType,
    serviceLine: f.serviceLine,
    packageDays: f.billingType === "pacote" ? intOrNull(f.packageDays) : null,
    validityDays:
      f.billingType === "pacote" || f.billingType === "mensal" ? intOrNull(f.validityDays) : null,
    daysPerWeek: f.billingType === "mensal" ? intOrNull(f.daysPerWeek) : null,
  };
}

export function billingForm(p: Product): BillingForm {
  return {
    billingType: p.billingType ?? "diaria",
    serviceLine: p.serviceLine ?? "creche",
    packageDays: p.packageDays === null ? "" : String(p.packageDays),
    validityDays: p.validityDays === null ? "" : String(p.validityDays),
    daysPerWeek: p.daysPerWeek === null ? "" : String(p.daysPerWeek),
  };
}

/** Resumo curto da cobrança para a lista: "Pacote · 10 diárias · 60 dias". */
export function billingSummary(p: Product): string {
  if (!p.billingType) return "";
  switch (p.billingType) {
    case "pacote":
      return ["Pacote", `${p.packageDays} diárias`, p.validityDays ? `vale ${p.validityDays} dias` : "sem prazo"].join(
        " · ",
      );
    case "mensal":
      return [
        "Mensal",
        p.daysPerWeek ? `${p.daysPerWeek}x por semana` : "uso livre",
        `vale ${p.validityDays ?? MONTHLY_VALIDITY_DAYS} dias`,
      ].join(" · ");
    default:
      return LABELS.billingType[p.billingType];
  }
}

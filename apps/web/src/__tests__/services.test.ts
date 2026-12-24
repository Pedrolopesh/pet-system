import type { Product } from "@petsystem/contracts";
import { productInputSchema } from "@petsystem/contracts";
import { describe, expect, it } from "vitest";
import { billingForm, billingPayload, billingSummary, EMPTY_BILLING } from "@/lib/services";

const product = (extra: Partial<Product>): Product => ({
  id: "1",
  name: "Serviço",
  category: "servico",
  price: 8000,
  cost: 0,
  stock: null,
  minStock: 0,
  durationMinutes: null,
  onlineBooking: false,
  performerRole: null,
  billingType: "diaria",
  serviceLine: "creche",
  packageDays: null,
  validityDays: null,
  daysPerWeek: null,
  occupiesSlot: false,
  active: true,
  ...extra,
});

describe("formulário de serviço da creche", () => {
  it("manda só os campos da forma de cobrança escolhida", () => {
    const f = { ...EMPTY_BILLING, packageDays: "10", validityDays: "60", daysPerWeek: "3" };
    expect(billingPayload({ ...f, billingType: "pacote" })).toEqual({
      billingType: "pacote",
      serviceLine: "creche",
      packageDays: 10,
      validityDays: 60,
      daysPerWeek: null,
    });
    expect(billingPayload({ ...f, billingType: "mensal" })).toMatchObject({ packageDays: null, validityDays: 60, daysPerWeek: 3 });
    expect(billingPayload({ ...f, billingType: "transporte", serviceLine: "transporte" })).toMatchObject({ packageDays: null, validityDays: null, daysPerWeek: null });
  });

  it("campo vazio vira null (sem prazo, uso livre)", () => {
    expect(billingPayload({ ...EMPTY_BILLING, billingType: "pacote", packageDays: "5" }).validityDays).toBeNull();
    expect(billingPayload({ ...EMPTY_BILLING, billingType: "mensal" }).daysPerWeek).toBeNull();
  });

  it("o que o formulário manda passa no contrato", () => {
    const base = { name: "Pacote", category: "servico", price: 70000, cost: 0, stock: null } as const;
    const ok = billingPayload({ ...EMPTY_BILLING, billingType: "pacote", packageDays: "10", validityDays: "60" });
    expect(productInputSchema.safeParse({ ...base, ...ok }).success).toBe(true);
    const missing = billingPayload({ ...EMPTY_BILLING, billingType: "pacote" });
    expect(productInputSchema.safeParse({ ...base, ...missing }).success).toBe(false);
  });

  it("ida e volta do produto para o formulário", () => {
    const p = product({ billingType: "pacote", packageDays: 10, validityDays: 60 });
    expect(billingPayload(billingForm(p))).toMatchObject({ billingType: "pacote", packageDays: 10, validityDays: 60 });
    expect(billingForm(product({ billingType: null, serviceLine: null }))).toEqual(EMPTY_BILLING);
  });

  it("resumo da cobrança na lista", () => {
    expect(billingSummary(product({ billingType: "pacote", packageDays: 10, validityDays: 60 }))).toBe("Pacote · 10 diárias · vale 60 dias");
    expect(billingSummary(product({ billingType: "pacote", packageDays: 5 }))).toBe("Pacote · 5 diárias · sem prazo");
    expect(billingSummary(product({ billingType: "mensal", daysPerWeek: 3 }))).toBe("Mensal · 3x por semana · vale 30 dias");
    expect(billingSummary(product({ billingType: "mensal", validityDays: 45 }))).toBe("Mensal · uso livre · vale 45 dias");
    expect(billingSummary(product({ billingType: "transporte" }))).toBe("Transporte (por dia)");
    expect(billingSummary(product({ category: "racao", billingType: null }))).toBe("");
  });
});

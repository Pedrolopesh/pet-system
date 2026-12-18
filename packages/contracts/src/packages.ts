/**
 * Compra de pacote ou mensal de um pet e o saldo de diárias (PET-44). O pacote e o mensal pertencem
 * a um pet gravado na compra; só esse pet consome. O vencimento é gravado na compra, então mudar o
 * serviço depois não altera compras já feitas.
 */

/** Compra de pacote ou mensal gravada na venda. */
export type SalePurchase = {
  id: string;
  /** pacote ou mensal. */
  kind: 'pacote' | 'mensal';
  service: { id: string; name: string };
  /** Diárias compradas (só pacote). */
  daysBought: number | null;
  daysUsed: number;
  /** Limite de dias por semana do mensal (segunda a domingo); null = uso livre. */
  daysPerWeek: number | null;
  purchasedAt: string;
  /** null = sem vencimento (pacote sem validade). */
  expiresAt: string | null;
};

/** Saldo de um pet a partir das compras em vigor. */
export type PetBalance = {
  pet: { id: string; name: string };
  /** Diárias que ainda podem ser usadas (compras em vigor somadas). */
  available: number;
  /** Compras em vigor pela ordem de consumo (a que vence antes primeiro). */
  purchases: { id: string; kind: 'pacote' | 'mensal'; remaining: number; expiresAt: string | null }[];
};

/** Cliente na tela de clientes: o saldo soma os pets do tutor. */
export type ClientBalance = {
  available: number;
  pets: { petId: string; available: number }[];
};

/** O resultado de um atendimento concluído quanto ao saldo do pet. */
export type BalanceUse = {
  /** Atendimento já tinha baixado (ou chegou de outra transação): nada foi baixado de novo. */
  alreadyUsed: boolean;
  /** Compra que baixou (quando baixou). */
  purchaseId: string | null;
  /** Diárias que o pet ainda pode usar depois deste atendimento. */
  remaining: number;
  /** Sem saldo válido: a creche oferece a diária avulsa no preço normal. */
  offerSingle: boolean;
  /** Limite de dias por semana do mensal atingido (só mensal). */
  weeklyLimitReached: boolean;
};

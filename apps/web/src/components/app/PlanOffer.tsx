"use client";

import { needsSingle, weekPlanText, type DayPlan } from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { crecheApi } from "@/lib/api";

/**
 * Contador do mensal na agenda (PET-76): a semana do pet no dia escolhido e o aceite da diária
 * avulsa, que vale só para aquele pet e dia. `petId` null = serviço que não gasta o mensal.
 */
export function usePlanOffer(petId: string | null, day: string, appointmentId?: string) {
  const key = petId && day ? `${petId}|${day}|${appointmentId ?? ""}` : "";
  const [loaded, setLoaded] = useState<{ key: string; plan: DayPlan | null } | null>(null);
  const [accepted, setAccepted] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!petId || !day) return;
    let stale = false;
    crecheApi.vagasPet(petId, day, appointmentId).then(
      (p) => !stale && setLoaded({ key: `${petId}|${day}|${appointmentId ?? ""}`, plan: p.plan ?? null }),
      // Sem o contador a API continua recusando o dia acima do limite.
      () => undefined,
    );
    return () => {
      stale = true;
    };
  }, [petId, day, appointmentId, version]);

  const plan = key && loaded?.key === key ? loaded.plan : null;
  const over = !!plan && needsSingle(plan);
  return {
    plan,
    over,
    single: over && accepted === key,
    accept: (yes: boolean) => setAccepted(yes ? key : ""),
    /** A semana mudou enquanto a tela estava aberta: busca de novo. */
    reload: useCallback(() => setVersion((v) => v + 1), []),
  };
}

export function PlanOffer({ offer }: { offer: ReturnType<typeof usePlanOffer> }) {
  if (!offer.plan) return null;
  return (
    <div className="full">
      <p className="muted small" role="status">
        Mensal: {weekPlanText(offer.plan)}
      </p>
      {offer.over && (
        <label className={`cr-check${offer.single ? " on" : ""}`}>
          <input type="checkbox" checked={offer.single} onChange={(e) => offer.accept(e.target.checked)} />
          <span>
            <strong>Reservar como diária avulsa</strong>
            <small>O plano já usou os dias desta semana.</small>
          </span>
        </label>
      )}
    </div>
  );
}

"use client";

import type { CarStatus } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { agendaApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const NEXT = { aguardando: "saiu", saiu: "pegou", pegou: "entregou" } as const;
const BUTTON = { saiu: "O carro saiu", pegou: "Pegou o pet", entregou: "Entregou o pet" } as const;
const STATE_LABEL = {
  aguardando: "Carro aguardando",
  saiu: "Carro a caminho",
  pegou: "Pet no carro",
  entregou: "Pet entregue",
} as const;
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Estado do carro no atendimento (PET-197): a equipe marca saiu, pegou e entregou, separado do status. */
export function CarroNaAgenda({ appointmentId }: { appointmentId: string }) {
  const toast = useToast();
  const [car, setCar] = useState<CarStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => agendaApi.car(appointmentId)).then(
      (c) => alive && setCar(c),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [appointmentId]);

  if (!car) return null;
  const next = car.carState === "entregou" ? null : NEXT[car.carState];
  async function advance() {
    if (!next || busy) return;
    setBusy(true);
    try {
      setCar(await agendaApi.setCar(appointmentId, next));
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card panel carro-agenda" aria-label="Estado do carro">
      <h3>
        <Icon name="clock" size={16} /> {STATE_LABEL[car.carState]}
      </h3>
      <p className="muted small">
        Busca prevista às {TIME.format(new Date(car.pickupForecastAt))} · entrega às {TIME.format(new Date(car.dropoffForecastAt))}
      </p>
      {next && (
        <button type="button" className="btn" disabled={busy} onClick={() => void advance()}>
          {BUTTON[next]}
        </button>
      )}
    </section>
  );
}

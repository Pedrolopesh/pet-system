"use client";

import type { CarStatus } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { agendaApi } from "@/lib/api";

const STATE_LABEL = {
  aguardando: "Carro aguardando",
  saiu: "Carro a caminho",
  pegou: "Pet no carro",
  entregou: "Pet entregue",
} as const;
const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/**
 * Estado do carro no atendimento (PET-197), só para ler: quem marca saiu, pegou e entregou é o
 * motorista, no celular dele (PET-279). Fica separado do status do atendimento.
 */
export function CarroNaAgenda({ appointmentId }: { appointmentId: string }) {
  const [car, setCar] = useState<CarStatus | null>(null);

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
  return (
    <section className="card panel carro-agenda" aria-label="Estado do carro">
      <h3>
        <Icon name="clock" size={16} /> {STATE_LABEL[car.carState]}
      </h3>
      <p className="muted small">
        Busca prevista às {TIME.format(new Date(car.pickupForecastAt))} · entrega às {TIME.format(new Date(car.dropoffForecastAt))}
      </p>
      <p className="muted small">O motorista marca o carro no celular dele.</p>
    </section>
  );
}

"use client";

import type { CarStatus } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { AtivarAvisos } from "@/components/portal/AtivarAvisos";
import { tutorApi } from "@/lib/tutor";

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const hhmm = (iso: string) => TIME.format(new Date(iso));

function stateText(c: CarStatus): string {
  if (c.carState === "entregou") return "Entregou";
  if (c.carState === "pegou") return "Pegou";
  if (c.carState === "saiu")
    return c.stopsBefore > 0 ? `Saiu · faltam ${c.stopsBefore} ${c.stopsBefore === 1 ? "parada" : "paradas"}` : "Saiu · é a sua vez";
  return "Ainda não saiu";
}

/** Horário do carro no portal do tutor (PET-197, telas 10 e 11): previsão, estado e o texto de atraso. */
export function CarroDoTutor({ slug }: { slug: string }) {
  const [cars, setCars] = useState<CarStatus[]>([]);
  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => tutorApi.car(slug)).then(
      (c) => alive && setCars(c),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [slug]);
  if (cars.length === 0) return null;
  return (
    <section className="card panel tutor-carro" aria-labelledby="tutor-carro">
      <h2 id="tutor-carro">Carro de hoje</h2>
      {cars.map((c) => (
        <div key={c.appointmentId} className="tutor-carro-item">
          <strong>{c.petName}</strong>
          <span className="badge info">{stateText(c)}</span>
          <p>
            Busca prevista às {hhmm(c.pickupForecastAt)} · entrega às {hhmm(c.dropoffForecastAt)}
          </p>
          {c.lateMinutes !== null && (
            <p className="badge warn" role="status">
              <Icon name="alert" size={14} /> O carro está com {c.lateMinutes} minutos de atraso. Avisamos quando ele chegar.
            </p>
          )}
        </div>
      ))}
      <AtivarAvisos slug={slug} petName={cars[0]!.petName} />
    </section>
  );
}

"use client";

import type { TutorAppointment } from "@petsystem/contracts";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { hhmm, minuteOfDay } from "@/lib/dates";
import { tutorApi } from "@/lib/tutor";

/** Texto do estado do banho: "Em andamento desde 14:05" ou "Pronto às 15:10". Sem hora, só o estado. */
export function banhoTexto(a: Pick<TutorAppointment, "status" | "startedAt" | "readyAt">): string {
  if (a.status === "pronto") return a.readyAt ? `Pronto às ${hhmm(minuteOfDay(a.readyAt))}` : "Pronto";
  return a.startedAt ? `Em andamento desde ${hhmm(minuteOfDay(a.startedAt))}` : "Em andamento";
}

/** Estado real do banho no portal do tutor (PET-235): a hora e a foto do pet pronto. */
export function BanhoEstado({ slug, appointment: a }: { slug: string; appointment: TutorAppointment }) {
  const [url, setUrl] = useState(a.photoUrl ?? null);
  const [tried, setTried] = useState(false);

  // O link vale 10 minutos: se a imagem falhar, pede um novo uma vez antes de desistir.
  async function refresh() {
    if (tried) return setUrl(null);
    setTried(true);
    try {
      setUrl((await tutorApi.appointmentPhoto(slug, a.id)).photoUrl);
    } catch {
      setUrl(null);
    }
  }

  return (
    <div className="banho-estado" role="status">
      <span className={`badge ${a.status === "pronto" ? "ok" : "gray"}`}>
        <Icon name={a.status === "pronto" ? "check" : "clock"} size={14} /> {banhoTexto(a)}
      </span>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="banho-foto" src={url} alt={`${a.pet.name} depois do banho`} onError={() => void refresh()} />
      )}
    </div>
  );
}

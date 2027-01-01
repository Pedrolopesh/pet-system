"use client";

import type { Appointment } from "@petsystem/contracts";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { agendaApi } from "@/lib/api";
import { hhmm, minuteOfDay } from "@/lib/dates";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const hora = (iso?: string | null) => (iso ? hhmm(minuteOfDay(iso)) : "—");

/** Bloco do banho no detalhe do atendimento (PET-235): início, fim e a foto do pet pronto. */
export function BanhoPanel({ appointment: a, onChanged }: { appointment: Appointment; onChanged: (a: Appointment) => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canPhoto = a.status === "em_atendimento" || a.status === "pronto";

  async function run(action: () => Promise<Appointment>, done: string) {
    setBusy(true);
    setError("");
    try {
      onChanged(await action());
      toast(done, "ok");
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <section className="banho-panel" aria-label="Banho">
      <dl>
        <div><dt>Início do banho</dt><dd className="num">{hora(a.startedAt)}</dd></div>
        <div><dt>Pet pronto</dt><dd className="num">{hora(a.readyAt)}</dd></div>
      </dl>
      {a.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="banho-foto" src={a.photoUrl} alt={`${a.pet.name} depois do banho`} />
      )}
      {canPhoto ? (
        <div className="form-actions">
          <input
            ref={input}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Foto do pet pronto"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run(() => agendaApi.photo(a.id, file), "Foto salva.");
            }}
          />
          <button className="btn ghost" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="camera" size={16} /> {a.photoUrl ? "Trocar a foto" : "Anexar foto do pet pronto"}
          </button>
          {a.photoUrl && (
            <button className="btn quiet danger-text" disabled={busy} onClick={() => void run(() => agendaApi.removePhoto(a.id), "Foto removida.")}>
              Remover foto
            </button>
          )}
        </div>
      ) : (
        <p className="muted small">A foto entra quando o banho começar.</p>
      )}
      <p className="muted small">JPEG, PNG ou WebP, até 5 MB.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

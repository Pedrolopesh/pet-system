"use client";

import { useState } from "react";
import { ApiError } from "@/lib/http";

/**
 * Encaixe em dia lotado (PET-115): a API pede confirmação a quem pode encaixar (dono e gerente).
 * `key` é o pedido como está no formulário: mudou o pedido, o aviso antigo deixa de valer.
 */
export function useOverCapacity(key: string) {
  const [asked, setAsked] = useState<{ key: string; message: string } | null>(null);
  return {
    message: asked?.key === key ? asked.message : null,
    /** true = o erro é o pedido de confirmação, e o aviso com o botão já cuida dele. */
    take(error: unknown): boolean {
      if (!(error instanceof ApiError) || !error.details?.needsConfirmation) return false;
      setAsked({ key, message: error.message });
      return true;
    },
  };
}

export function OverCapacityPrompt({
  message,
  busy,
  onConfirm,
}: {
  message: string | null;
  busy: boolean;
  onConfirm: () => void;
}) {
  if (!message) return null;
  return (
    <div className="cr-alert warn over-capacity full" role="alert">
      <div>
        <strong>Dia lotado</strong>
        <p>{message}</p>
      </div>
      <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={onConfirm}>
        {busy ? "Confirmando..." : "Confirmar encaixe"}
      </button>
    </div>
  );
}

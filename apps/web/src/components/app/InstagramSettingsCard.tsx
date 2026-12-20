"use client";

import type { InstagramConnection } from "@petsystem/contracts";
import { INSTAGRAM_STATE_LABELS } from "@petsystem/contracts";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { instagramApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { hours } from "./InstagramScreen";

const tone = (state: InstagramConnection["state"]): string =>
  state === "ativa" ? "ok" : state === "erro" ? "danger" : state === "desconectada" ? "gray" : "warn";

/**
 * Seção "Instagram" nas configurações da creche: o estado da conexão e os botões Conectar e
 * Desconectar, que só aparecem para o dono. A fila "para marcar" fica na tela Instagram.
 */
export function InstagramSettingsCard({
  connection,
  canEdit,
  onSaved,
  open = true,
  onToggle,
}: {
  connection: InstagramConnection;
  canEdit: boolean;
  onSaved: () => void;
  /** PET-94: grupo do acordeão de configurações; sem onToggle o cartão abre sempre. */
  open?: boolean;
  onToggle?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      onSaved();
      toast(done);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card panel rise instagram-settings" aria-labelledby="instagram-settings">
      <header className="instagram-head">
        {onToggle ? (
          <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
            <span className="acc-title">
              <h3 id="instagram-settings">Instagram</h3>
              <p className="muted small">Conta Business da creche. A busca roda a cada {hours(connection.intervalMinutes)}.</p>
            </span>
            <span className={`badge ${tone(connection.state)}`}>{INSTAGRAM_STATE_LABELS[connection.state]}</span>
            <Icon name="chevron" size={18} />
          </button>
        ) : (
          <div>
            <h3 id="instagram-settings">Instagram</h3>
            <p className="muted small">Conta Business da creche. A busca roda a cada {hours(connection.intervalMinutes)}.</p>
          </div>
        )}
        <div className="instagram-state">
          <span className={`badge ${tone(connection.state)}`}>{INSTAGRAM_STATE_LABELS[connection.state]}</span>
          {canEdit && (
            <>
              <button
                className="btn sm"
                disabled={busy}
                onClick={() => run(() => instagramApi.connect(), "Conexão registrada.")}
              >
                Conectar
              </button>
              {connection.state !== "desconectada" && (
                <button
                  className="btn sm quiet"
                  disabled={busy}
                  onClick={() => run(() => instagramApi.disconnect(), "Instagram desconectado.")}
                >
                  Desconectar
                </button>
              )}
            </>
          )}
        </div>
      </header>
      {open && (
        <>
          {connection.state === "aguardando_aprovacao" && (
            <p className="notice-inline" role="status">
              Aguardando aprovação da Meta. Enquanto isso, as fotos e vídeos do dia entram pelo diário da creche.
            </p>
          )}
          <p className="muted small">
            <Link href="/app/instagram/">
              <Icon name="arrow" size={14} /> Fila para marcar
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
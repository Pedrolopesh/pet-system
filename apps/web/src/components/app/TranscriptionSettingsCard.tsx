"use client";

import type { TranscriptionSettings } from "@petsystem/contracts";
import { TRANSCRIPTION_NOTICE } from "@petsystem/contracts";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { diaryApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const QUANDO = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });

/**
 * "Áudio e transcrição" nas configurações da creche (PET-234, tela 18). O recurso nasce desligado.
 * Só o dono liga, depois de ler e confirmar o aviso do serviço externo; desligar não pede aviso.
 */
export function TranscriptionSettingsCard({
  settings,
  canEdit,
  onSaved,
  open = true,
  onToggle,
}: {
  settings: TranscriptionSettings;
  canEdit: boolean;
  onSaved: () => void;
  open?: boolean;
  onToggle?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState("");

  async function aplicar(enabled: boolean) {
    setBusy(true);
    setErro("");
    try {
      await diaryApi.setTranscription(enabled);
      setConfirmando(false);
      onSaved();
      toast(enabled ? "Transcrição ligada." : "Transcrição desligada.");
    } catch (e) {
      setErro(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const bloqueado = !canEdit || busy || (!settings.enabled && !settings.available);
  const titulo = (
    <span className="acc-title">
      <h3 id="transcricao-settings">Áudio e transcrição</h3>
      <p className="muted small">A equipe grava pelo celular ao postar. O texto aparece sozinho quando a transcrição está ligada.</p>
    </span>
  );

  return (
    <section className="card panel rise transcricao-settings" aria-labelledby="transcricao-settings" id="audio">
      {onToggle ? (
        <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
          {titulo}
          <span className={`badge ${settings.enabled ? "ok" : "gray"}`}>{settings.enabled ? "Ligada" : "Desligada"}</span>
          <Icon name="chevron" size={18} />
        </button>
      ) : (
        <header>{titulo}</header>
      )}
      {open && (
        <div className="menu-linhas">
          <label className="menu-linha">
            <span className="menu-nome">Transcrever sozinho</span>
            <span className="muted small">Padrão: desligado. O áudio é enviado a um serviço externo, que devolve o texto.</span>
            <input
              type="checkbox"
              role="switch"
              aria-label="Transcrever sozinho"
              checked={settings.enabled}
              disabled={bloqueado}
              onChange={(e) => (e.target.checked ? setConfirmando(true) : void aplicar(false))}
            />
          </label>
          {!settings.available && !settings.enabled && (
            <p className="ficha-aviso atencao" role="status">
              <Icon name="alert" size={18} />
              <span>A transcrição ainda não está disponível neste servidor. Peça à We Tech para cadastrar a chave do serviço.</span>
            </p>
          )}
          {!canEdit && <p className="muted small">Só o dono da creche liga ou desliga a transcrição.</p>}
          {settings.acceptedAt && (
            <p className="muted small">
              Aviso aceito{settings.acceptedBy ? ` por ${settings.acceptedBy}` : ""} em {QUANDO.format(new Date(settings.acceptedAt))}.
            </p>
          )}
          {erro && !confirmando && <p className="error" role="alert">{erro}</p>}
        </div>
      )}

      <Modal
        open={confirmando}
        title="Ligar a transcrição?"
        onClose={() => setConfirmando(false)}
        footer={
          <>
            <button type="button" className="btn quiet" onClick={() => setConfirmando(false)}>Cancelar</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void aplicar(true)}>
              {busy ? "Ligando..." : "Confirmar e ligar"}
            </button>
          </>
        }
      >
        <p>{TRANSCRIPTION_NOTICE}</p>
        {erro && <p className="error" role="alert">{erro}</p>}
      </Modal>
    </section>
  );
}

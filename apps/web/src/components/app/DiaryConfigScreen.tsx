"use client";

import type { DiaryConfig, DiaryConfigChange, DiaryConfigKey, DiaryConfigState } from "@petsystem/contracts";
import {
  DIARY_CONFIG_DEFAULT,
  DIARY_CONFIG_KEYS,
  DIARY_CONFIG_TEXTS,
  diaryConfigChanges,
  diaryConfigOffDefault,
} from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { Skeletons } from "@/components/ui";
import { diaryApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const DIA_MES = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });
const ligado = (v: boolean) => (v ? "ligado" : "desligado");

/** Interruptor de 44 px de altura: a linha inteira é o alvo do toque. */
function Opcao({
  k,
  on,
  desde,
  disabled,
  onChange,
}: {
  k: DiaryConfigKey;
  on: boolean;
  desde?: string;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = DIARY_CONFIG_TEXTS[k];
  const padrao = DIARY_CONFIG_DEFAULT[k];
  return (
    <li className="mom-opcao">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={t.label}
        className="mom-linha"
        disabled={disabled}
        onClick={() => onChange(!on)}
      >
        <span className="mom-texto">
          <b>{t.label}</b>
          <span className="muted small">{!on && desde ? `Desligado pela creche em ${DIA_MES.format(new Date(desde))}.` : t.help}</span>
        </span>
        <span className="mom-lado">
          <span className={`mom-chave${on ? " on" : ""}`} aria-hidden="true" />
          <span className="muted small">Padrão: {ligado(padrao)}</span>
        </span>
      </button>
    </li>
  );
}

/**
 * Configuração de momentos e áudio (PET-236, tela 18). O padrão (tudo ligado) vale desde o primeiro
 * dia. Salvar passa antes por um passo de conferir o que muda; desligar vale só para registros novos.
 */
export function DiaryConfigScreen() {
  const { me, can } = useSession();
  const toast = useToast();
  const [state, setState] = useState<DiaryConfigState | null>(null);
  const [draft, setDraft] = useState<DiaryConfig | null>(null);
  const [loadError, setLoadError] = useState("");
  const [changes, setChanges] = useState<DiaryConfigChange[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");

  const load = useCallback(
    () =>
      diaryApi.config().then(
        (s) => {
          setState(s);
          setLoadError("");
          setDraft(s.config);
        },
        (e) => setLoadError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (loadError)
    return (
      <div className="mom-erro" role="alert">
        <p className="error">{loadError}</p>
        <button type="button" className="btn sm" onClick={() => void load()}>Tentar de novo</button>
      </div>
    );
  if (!state || !draft || !me) return <Skeletons count={3} height={120} />;

  const canEdit = can("manageDiaryConfig") && !me.shop.isDemo;
  const pending = diaryConfigChanges(state.config, draft);
  const fora = diaryConfigOffDefault(draft);
  const set = (k: DiaryConfigKey, v: boolean) => setDraft({ ...draft, [k]: v });
  const grupo = (g: "momentos" | "audio") => DIARY_CONFIG_KEYS.filter((k) => DIARY_CONFIG_TEXTS[k].group === g);

  // Passo de conferir: a API devolve o que vai mudar antes de qualquer gravação.
  async function conferir() {
    if (!draft) return;
    setBusy(true);
    setSaveError("");
    try {
      const r = await diaryApi.reviewConfig(draft);
      if (r.changes.length === 0) {
        toast("Nada mudou. Altere uma opção antes de salvar.", "info");
        return;
      }
      setChanges(r.changes);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function salvar() {
    if (!draft || !changes) return;
    setBusy(true);
    setSaveError("");
    try {
      const s = await diaryApi.saveConfig(draft, changes.map((c) => c.key));
      setState(s);
      setDraft(s.config);
      setChanges(null);
      toast("Configuração salva. Vale para os registros novos.", "ok");
    } catch (e) {
      // Nada foi gravado: a configuração anterior continua valendo.
      setSaveError(`${friendly(e)} A configuração anterior continua valendo.`);
      toast("Não foi possível salvar. A configuração anterior continua valendo.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-page mom-config">
      <header className="page-head">
        <div>
          <h2>Configuração de momentos e áudio</h2>
          <p>O padrão já vale desde o primeiro dia · a creche liga e desliga quando quiser</p>
        </div>
      </header>
      <div className="mom-cards">
        <section className="card panel" aria-labelledby="mom-momentos">
          <h3 id="mom-momentos">Momentos do dia</h3>
          <ul className="mom-lista">
            {grupo("momentos").map((k) => (
              <Opcao key={k} k={k} on={draft[k]} desde={state.offSince[k]} disabled={!canEdit || busy} onChange={(v) => set(k, v)} />
            ))}
          </ul>
        </section>
        <section className="card panel" aria-labelledby="mom-audio">
          <h3 id="mom-audio">Áudio e transcrição</h3>
          <ul className="mom-lista">
            {grupo("audio").map((k) => (
              <Opcao key={k} k={k} on={draft[k]} desde={state.offSince[k]} disabled={!canEdit || busy} onChange={(v) => set(k, v)} />
            ))}
          </ul>
          <p className="muted small">A transcrição usa o serviço configurado pela We Tech.</p>
          {!state.transcriptionReady && (
            <p className="ficha-aviso atencao" role="status">
              <Icon name="alert" size={18} />
              <span>A transcrição só roda depois que o dono liga e aceita o aviso em Configurações, e com o serviço disponível no servidor.</span>
            </p>
          )}
        </section>
      </div>

      {!canEdit && <p className="muted small">Só o dono e o gerente da creche mudam esta configuração.</p>}
      <div className="mom-rodape">
        <button type="button" className="btn" disabled={!canEdit || busy || pending.length === 0} onClick={() => void conferir()}>
          Salvar
        </button>
        <button type="button" className="btn quiet" disabled={!canEdit || busy || fora.length === 0} onClick={() => setDraft({ ...DIARY_CONFIG_DEFAULT })}>
          Voltar ao padrão
        </button>
        <p className="muted small" role="status">
          {fora.length === 0
            ? "Tudo no padrão."
            : `${fora.length} ${fora.length === 1 ? "opção diferente" : "opções diferentes"} do padrão: ${fora.map((k) => DIARY_CONFIG_TEXTS[k].label).join(", ")}`}
        </p>
      </div>

      <Modal
        open={changes !== null}
        title="Conferir antes de salvar"
        onClose={() => (busy ? undefined : setChanges(null))}
        footer={
          <>
            <button type="button" className="btn quiet" disabled={busy} onClick={() => setChanges(null)}>Voltar e ajustar</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void salvar()}>
              {busy ? "Salvando..." : "Confirmar e salvar"}
            </button>
          </>
        }
      >
        <p>{changes?.length === 1 ? "Esta opção vai mudar:" : "Estas opções vão mudar:"}</p>
        <ul className="mom-mudancas">
          {changes?.map((c) => (
            <li key={c.key}>
              <b>{c.label}</b>: {ligado(c.from)} → {ligado(c.to)}
            </li>
          ))}
        </ul>
        <p className="muted small">Vale só para os registros novos. O que já foi gravado continua aparecendo.</p>
        {saveError && <p className="error" role="alert">{saveError}</p>}
      </Modal>
    </div>
  );
}

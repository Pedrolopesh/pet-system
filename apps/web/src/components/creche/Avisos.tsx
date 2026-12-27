"use client";

import type { TutorNotice } from "@petsystem/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/Icon";
import { Skeletons } from "@/components/ui";
import { noticesApi } from "@/lib/api";
import { messageWhen } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton } from "./Drawer";

/** Mensagens (ESTILO-A2 · 09): avisos enviados à esquerda, "Novo aviso" à direita. */
export function AvisosCreche({ initialDay = "" }: { initialDay?: string }) {
  const toast = useToast();
  const [list, setList] = useState<TutorNotice[] | null>(null);
  const [text, setText] = useState("");
  const [day, setDay] = useState(initialDay);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const area = useRef<HTMLTextAreaElement>(null);
  const load = useCallback(() => noticesApi.list().then(setList, (e) => toast(friendly(e), "error")), [toast]);
  useEffect(() => {
    void load();
  }, [load]);

  async function send() {
    setBusy(true);
    try {
      await noticesApi.send({ text, ...(day ? { day } : {}) });
      toast("Aviso enviado aos tutores.", "ok");
      setText("");
      setDay("");
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cr msg">
      <PageHeader title="Mensagens" subtitle="Avisos aos tutores.">
        <button type="button" className="btn ghost" onClick={() => area.current?.focus()}>
          <Icon name="plus" size={18} /> Novo aviso
        </button>
      </PageHeader>
      <div className="msg-grid">
        <div className="costura" aria-hidden="true" />
        <section className="msg-col" aria-labelledby="msg-enviados">
          <h3 className="tit" id="msg-enviados">
            Avisos enviados <span>Os tutores veem no portal e no celular.</span>
          </h3>
          <div className="corpo">
          {!list ? (
            <Skeletons count={3} height={60} />
          ) : list.length === 0 ? (
            <p className="msg-vazio">Nenhum aviso enviado ainda.</p>
          ) : (
            <ul className="msg-lista">
              {list.map((n) => (
                <li key={n.id} className="msg-item">
                  <div>
                    <strong>{n.text}</strong>
                    <small>
                      {messageWhen(n.sentAt, now)} · {n.author}
                      {n.day ? ` · dia ${n.day.slice(8)}/${n.day.slice(5, 7)}` : ""}
                    </small>
                  </div>
                  <span className="badge ok">
                    <Icon name="check" size={14} /> Enviado
                  </span>
                </li>
              ))}
            </ul>
          )}
          </div>
        </section>
        <aside className="msg-col" aria-labelledby="msg-novo">
          <h3 className="tit" id="msg-novo">
            Novo aviso
          </h3>
          <div className="corpo">
          <div className="msg-form">
            <p className="msg-dica">Para todos os tutores da creche.</p>
            <label className="field">
              <span>Para</span>
              <input className="input" value="Todos os tutores" readOnly aria-readonly="true" />
            </label>
            <label className="field">
              <span>Mensagem</span>
              <textarea
                ref={area}
                className="input"
                rows={4}
                maxLength={300}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Dia relacionado (opcional)</span>
              <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </label>
            <ActionButton busy={busy} className="btn lg" disabled={!text.trim()} onClick={() => void send()}>
              Enviar aviso
            </ActionButton>
            <p className="msg-dica">
              O tutor vê o aviso na área dele e, se tiver e-mail cadastrado, recebe também por e-mail.
            </p>
          </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

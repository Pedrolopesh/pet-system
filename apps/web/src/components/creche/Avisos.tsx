"use client";

import type { TutorNotice } from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Skeletons } from "@/components/ui";
import { noticesApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton } from "./Drawer";

export function AvisosCreche({ initialDay = "" }: { initialDay?: string }) {
  const toast = useToast();
  const [list, setList] = useState<TutorNotice[] | null>(null);
  const [text, setText] = useState("");
  const [day, setDay] = useState(initialDay);
  const [busy, setBusy] = useState(false);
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
    <div className="cr">
      <PageHeader title="Avisos" subtitle="Recados que aparecem na área do tutor" />
      <div className="cr-grid-2">
        <section className="cr-card">
          <h3>Histórico</h3>
          {!list ? (
            <Skeletons count={3} height={60} />
          ) : list.length === 0 ? (
            <p className="cr-sub">Nenhum aviso enviado ainda.</p>
          ) : (
            <ul className="av-list">
              {list.map((n) => (
                <li key={n.id}>
                  <p>{n.text}</p>
                  <small>
                    {new Date(n.sentAt).toLocaleString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · {n.author}
                    {n.day ? ` · dia ${n.day.slice(8)}/${n.day.slice(5, 7)}` : ""}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="cr-card">
          <h3>Novo aviso</h3>
          <label className="field">
            <span>Mensagem</span>
            <textarea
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
          <ActionButton busy={busy} disabled={!text.trim()} onClick={() => void send()}>
            Enviar aviso
          </ActionButton>
          <p className="cr-sub">O tutor vê o aviso na área dele e, se tiver e-mail cadastrado, recebe também por e-mail.</p>
        </aside>
      </div>
    </div>
  );
}

"use client";

import type { SupportConversation, SupportThread } from "@petsystem/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { EmptyState, Skeletons } from "@/components/ui";
import { supportApi } from "@/lib/api";
import { when } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const CLOCK = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Quem escreveu cada lado da mensagem, do jeito que o painel mostra. */
const senderLabel = (who: string, who2: { clientName: string | null; tutorEmail: string }) =>
  who === "tutor"
    ? who2.clientName ?? who2.tutorEmail
    : who === "agente"
      ? "Assistente"
      : "Sua resposta";

/** Computador (a partir de 901 px): lista e conversa lado a lado. Antes de montar, vale o celular. */
function useComputador(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const m = window.matchMedia("(min-width: 901px)");
    const sync = () => setOn(m.matches);
    sync();
    m.addEventListener?.("change", sync);
    return () => m.removeEventListener?.("change", sync);
  }, []);
  return on;
}

/**
 * Atendimento "Fale com a creche" no painel (PET-14): a caixa de entrada com os pendentes e a
 * conversa aberta, com a resposta da creche. Só dono e gerente veem a tela (a API bloqueia os
 * outros com 403).
 */
export function SupportBoard() {
  const toast = useToast();
  const [list, setList] = useState<SupportConversation[] | null>(null);
  const [failure, setFailure] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const computador = useComputador();

  const load = () =>
    supportApi
      .list()
      .then((r) => {
        setList(r);
        setFailure("");
      })
      .catch((e) => setFailure(friendly(e)));
  useEffect(() => {
    void load();
  }, []);

  // No computador a conversa fica ao lado da lista: a primeira com pendentes já vem aberta.
  useEffect(() => {
    if (!computador || !list || openId || !list.length) return;
    const primeira = list.find((c) => c.pending > 0) ?? list[0];
    if (primeira) void open(primeira);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computador, list, openId]);

  async function open(c: SupportConversation) {
    setOpenId(c.id);
    setThread(null);
    setText("");
    try {
      setThread(await supportApi.thread(c.id));
    } catch (e) {
      toast(friendly(e), "error");
    }
  }

  async function reply(e: FormEvent) {
    e.preventDefault();
    if (!thread || !text.trim() || sending) return;
    setSending(true);
    try {
      const updated = await supportApi.reply(thread.id, text.trim());
      setThread(updated);
      setText("");
      void load();
    } catch (err) {
      toast(friendly(err), "error");
    } finally {
      setSending(false);
    }
  }

  if (failure)
    return (
      <div className="card panel">
        <EmptyState icon="alert" title="Não deu para abrir o atendimento" text={failure} />
      </div>
    );

  return (
    <div className={`support-layout ${openId ? "with-open" : ""}`}>
      <section className="support-list card panel" aria-label="Conversas">
        <h3>Conversas</h3>
        {!list ? (
          <Skeletons count={3} height={64} />
        ) : list.length ? (
          <ul>
            {list.map((c) => (
              <li key={c.id}>
                <button className={`support-item ${c.id === openId ? "open" : ""}`} onClick={() => void open(c)}>
                  <span className="support-item-head">
                    <strong>{c.clientName ?? c.tutorEmail}</strong>
                    <small className="support-item-when">{when(c.lastMessageAt)}</small>
                  </span>
                  {c.clientName && <small className="support-item-email">{c.tutorEmail}</small>}
                  <span className="who">
                    {c.pending > 0 && <span className="badge danger">{c.pending} pendente{c.pending > 1 ? "s" : ""}</span>}
                    <small className="support-item-preview">{c.lastMessage ? `${senderLabel(c.lastMessage.sender, c)}: ${c.lastMessage.body}` : "sem mensagens"}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="chat" title="Nenhuma conversa ainda" text="Quando um tutor mandar mensagem pela aba “Fale com a creche”, ela aparece aqui." />
        )}
      </section>

      {!openId && computador && list && (
        <section className="support-thread support-vazia card panel" aria-label="Conversa">
          <EmptyState icon="chat" title="Escolha uma conversa" text="A conversa aparece aqui, com o campo para responder ao tutor." />
        </section>
      )}
      {openId && (
        <section className="support-thread card panel" aria-label="Conversa">
          <header className="support-thread-head">
            <button className="icon-btn back" aria-label="Voltar para a lista" onClick={() => { setOpenId(null); setThread(null); }}>
              <Icon name="left" size={18} />
            </button>
            <div>
              <strong>{thread?.clientName ?? thread?.tutorEmail ?? "Conversa"}</strong>
              <small className="muted">{thread?.tutorEmail}</small>
            </div>
          </header>
          {!thread ? (
            <Skeletons count={3} height={48} />
          ) : (
            <>
              <ol className="support-messages">
                {thread.messages.length ? (
                  thread.messages.map((m) => (
                    <li key={m.id} className={`chat-msg ${m.sender}`}>
                      <div className="bubble">
                        <small className="muted">
                          {senderLabel(m.sender, thread)} · {CLOCK.format(new Date(m.createdAt))}
                        </small>
                        <p>{m.body}</p>
                      </div>
                    </li>
                  ))
                ) : (
                  <p className="muted small">Esta conversa ainda não tem mensagens.</p>
                )}
              </ol>
              <form className="tutor-chat-form" onSubmit={reply}>
                <label className="grow">
                  <span className="sr-only">Resposta para o tutor</span>
                  <textarea
                    className="input"
                    rows={2}
                    maxLength={2000}
                    placeholder="Escreva a resposta…"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
                <button className="btn" type="submit" disabled={sending || !text.trim()}>
                  {sending ? "Enviando..." : "Responder"}
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </div>
  );
}
"use client";

import type { TutorConversation } from "@petsystem/contracts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { EmptyState, Skeletons } from "@/components/ui";
import { friendly } from "@/lib/messages";
import { tutorApi } from "@/lib/tutor";

const CLOCK = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/**
 * A aba "Fale com a creche" do portal (PET-14): o tutor manda dúvida, problema ou sugestão;
 * o agente responde o que lê do cadastro da creche e o resto a creche responde em breve.
 */
export function TutorSupport({ slug, shopName }: { slug: string; shopName: string }) {
  const [conv, setConv] = useState<TutorConversation | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState("");
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    tutorApi.support.thread(slug).then(setConv, (e) => setFailure(friendly(e)));
  }, [slug]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [conv?.messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      setConv(await tutorApi.support.send(slug, body));
      setText("");
      setFailure("");
    } catch (err) {
      setFailure(friendly(err));
    } finally {
      setSending(false);
    }
  }

  if (failure && !conv)
    return (
      <section className="card panel tutor-chat">
        <EmptyState icon="chat" title="Não deu para abrir a conversa" text={failure} />
      </section>
    );
  if (!conv)
    return (
      <section className="card panel tutor-chat">
        <Skeletons count={3} height={64} />
      </section>
    );

  const sender = (who: string) => (who === "tutor" ? "Você" : who === "agente" ? "Assistente" : shopName);

  return (
    <section className="card panel tutor-chat" aria-label="Fale com a creche">
      <header className="tutor-chat-head">
        <h3>Fale com a creche</h3>
        <p className="muted small">
          Dúvida, problema ou sugestão: o assistente responde o que está no cadastro da creche e o
          resto a creche responde em breve.
        </p>
      </header>
      {conv.messages.length ? (
        <ol className="tutor-chat-list">
          {conv.messages.map((m) => (
            <li key={m.id} className={`chat-msg ${m.sender}`}>
              <div className="bubble">
                <small className="muted">
                  {sender(m.sender)} · {CLOCK.format(new Date(m.createdAt))}
                  {m.sender === "tutor" && m.needsReply ? " · aguardando a creche" : ""}
                </small>
                <p>{m.body}</p>
              </div>
            </li>
          ))}
          <li ref={end} aria-hidden="true" className="chat-anchor" />
        </ol>
      ) : (
        <p className="muted small tutor-chat-empty">
          Escreva abaixo: a creche recebe por aqui e responde em breve.
        </p>
      )}
      {failure && (
        <p className="error small" role="alert">
          {failure}
        </p>
      )}
      <form className="tutor-chat-form" onSubmit={send}>
        <label className="grow">
          <span className="sr-only">Mensagem para a creche</span>
          <textarea
            className="input"
            rows={2}
            maxLength={1000}
            placeholder={`Ex.: quanto custa a diária de creche?`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(e);
              }
            }}
          />
        </label>
        <button className="btn" type="submit" disabled={sending || !text.trim()}>
          {sending ? "Enviando..." : "Enviar"}
        </button>
      </form>
    </section>
  );
}
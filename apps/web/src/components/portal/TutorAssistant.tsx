"use client";

import type { AssistantThread } from "@petsystem/contracts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { EmptyState, Skeletons } from "@/components/ui";
import { friendly } from "@/lib/messages";
import { tutorApi } from "@/lib/tutor";
import { ApiError } from "@/lib/http";

const EMPTY_MESSAGE = "Digite sua pergunta antes de enviar.";
const CLOCK = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/**
 * Atendimento com o assistente de IA (PET-36): o tutor tira dúvidas sobre horários, vacinas e
 * serviços. O assistente não agenda nem cancela: isso segue nos botões do portal. Se ele falhar,
 * o aviso aparece aqui e a conversa anterior continua na tela.
 */
export function TutorAssistant({ slug }: { slug: string }) {
  const [thread, setThread] = useState<AssistantThread | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState("");
  const [emptyError, setEmptyError] = useState(false);
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    tutorApi.assistant.thread(slug).then(setThread, (e) => setFailure(friendly(e)));
  }, [slug]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [thread?.messages.length, sending]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (sending) return;
    if (!body) {
      setFailure("");
      setEmptyError(true);
      return;
    }
    setEmptyError(false);
    setSending(true);
    setFailure("");
    try {
      setThread(await tutorApi.assistant.ask(slug, body));
      setText("");
    } catch (err) {
      // A pergunta fica no campo para o tutor tentar de novo; o histórico não muda.
      // O 429 do assistente traz o motivo (limite do minuto, do dia ou pergunta em andamento).
      setFailure(err instanceof ApiError && err.status === 429 ? err.message : friendly(err));
    } finally {
      setSending(false);
    }
  }

  if (failure && !thread)
    return (
      <section className="card panel tutor-chat">
        <EmptyState icon="chat" title="Não deu para abrir a conversa" text={failure} />
      </section>
    );
  if (!thread)
    return (
      <section className="card panel tutor-chat">
        <Skeletons count={3} height={64} />
      </section>
    );

  return (
    <section className="card panel tutor-chat" aria-label="Assistente virtual">
      <header className="tutor-chat-head">
        <h3>Assistente virtual</h3>
        <p className="muted small">
          Tire dúvidas sobre horários, vacinas e serviços. Para agendar ou cancelar, use os botões do portal.
        </p>
      </header>
      {thread.messages.length || sending ? (
        <ol className="tutor-chat-list">
          {thread.messages.map((m) => (
            <li key={m.id} className={`chat-msg ${m.role === "tutor" ? "tutor" : "agente"}`}>
              <div className="bubble">
                <small className="muted">
                  {m.role === "tutor" ? "Você" : "Assistente"} · {CLOCK.format(new Date(m.createdAt))}
                </small>
                <p>{m.body}</p>
              </div>
            </li>
          ))}
          {sending && (
            <li className="chat-msg agente" role="status">
              <div className="bubble">
                <p className="muted">Assistente está escrevendo...</p>
              </div>
            </li>
          )}
          <li ref={end} aria-hidden="true" className="chat-anchor" />
        </ol>
      ) : (
        <p className="muted small tutor-chat-empty">
          Pergunte, por exemplo, quando vence a vacina do seu pet ou qual é o próximo agendamento.
        </p>
      )}
      {failure && (
        <p className="error small" role="alert">
          {failure}
        </p>
      )}
      {emptyError && (
        <p className="error small" role="alert">
          {EMPTY_MESSAGE}
        </p>
      )}
      <form className="tutor-chat-form" onSubmit={send}>
        <label className="grow">
          <span className="sr-only">Pergunta para o assistente</span>
          <textarea
            className="input"
            rows={2}
            maxLength={1000}
            placeholder="Ex.: quando vence a vacina do meu pet?"
            value={text}
            aria-invalid={emptyError || undefined}
            aria-describedby={emptyError ? "tutor-chat-empty-error" : undefined}
            onChange={(e) => {
              setText(e.target.value);
              if (emptyError) setEmptyError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(e);
              }
            }}
          />
          {emptyError && (
            <span id="tutor-chat-empty-error" className="error small" role="alert">
              {EMPTY_MESSAGE}
            </span>
          )}
        </label>
        <button className="btn" type="submit" disabled={sending}>
          {sending ? "Enviando..." : "Enviar"}
        </button>
      </form>
    </section>
  );
}

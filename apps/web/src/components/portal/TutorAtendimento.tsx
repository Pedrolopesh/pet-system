"use client";

import { useEffect, useState } from "react";
import { tutorApi } from "@/lib/tutor";
import { TutorAssistant } from "./TutorAssistant";
import { TutorSupport } from "./TutorSupport";

/** A aba de atendimento do portal: a conversa com a creche (PET-14) e, se houver chave, o assistente de IA (PET-36). */
export function TutorAtendimento({ slug, shopName }: { slug: string; shopName: string }) {
  const [temAssistente, setTemAssistente] = useState(false);
  const [mode, setMode] = useState<"assistente" | "creche">("assistente");

  useEffect(() => {
    let vivo = true;
    Promise.resolve()
      .then(() => tutorApi.assistant.thread(slug))
      .then(
        (t) => vivo && setTemAssistente(t.available === true),
        () => undefined,
      );
    return () => {
      vivo = false;
    };
  }, [slug]);

  // Sem chave no servidor o assistente só daria erro: fica a conversa com a creche.
  if (!temAssistente) return <TutorSupport slug={slug} shopName={shopName} />;

  return (
    <div className="tutor-atendimento">
      <div className="chips" role="group" aria-label="Como você quer ser atendido">
        <button type="button" className="chip" aria-pressed={mode === "assistente"} onClick={() => setMode("assistente")}>
          Assistente virtual
        </button>
        <button type="button" className="chip" aria-pressed={mode === "creche"} onClick={() => setMode("creche")}>
          Falar com a creche
        </button>
      </div>
      {mode === "assistente" ? <TutorAssistant slug={slug} /> : <TutorSupport slug={slug} shopName={shopName} />}
    </div>
  );
}

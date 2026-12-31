"use client";

import { useState } from "react";
import { TutorAssistant } from "./TutorAssistant";
import { TutorSupport } from "./TutorSupport";

/** A aba de atendimento do portal: o assistente de IA (PET-36) ou a conversa com a creche (PET-14). */
export function TutorAtendimento({ slug, shopName }: { slug: string; shopName: string }) {
  const [mode, setMode] = useState<"assistente" | "creche">("assistente");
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

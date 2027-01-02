"use client";

import { useState } from "react";
import { DaySummary } from "@/components/app/DaySummary";
import { DiaryBoard } from "@/components/app/DiaryBoard";

type Aba = "resumo" | "mural";

/** Diário da equipe: resumo do dia por pet (PET-236) e o mural de posts, numa faixa de subabas só. */
export function DiaryHub() {
  const [aba, setAba] = useState<Aba>("resumo");
  const [novo, setNovo] = useState(false);
  const ir = (a: Aba, registrar = false) => {
    setNovo(registrar);
    setAba(a);
  };
  return (
    <div className="diary-hub">
      <div className="tabs" role="tablist" aria-label="Diário">
        <button type="button" role="tab" aria-selected={aba === "resumo"} className={`tab${aba === "resumo" ? " on" : ""}`} onClick={() => ir("resumo")}>
          Resumo do dia
        </button>
        <button type="button" role="tab" aria-selected={aba === "mural"} className={`tab${aba === "mural" ? " on" : ""}`} onClick={() => ir("mural")}>
          Mural
        </button>
      </div>
      {aba === "resumo" ? <DaySummary onOpenMural={(registrar) => ir("mural", registrar)} /> : <DiaryBoard startNew={novo} />}
    </div>
  );
}

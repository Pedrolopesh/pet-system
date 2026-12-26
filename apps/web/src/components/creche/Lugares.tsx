"use client";

import { TURMA_LABEL, type TurmasDay } from "@petsystem/contracts";
import { useState } from "react";
import { DogBySize, ServiceIcon, TURMA_SCALE, type Turma } from "@/components/design";
import { TurmaFix } from "./TurmaFix";
import { toDay } from "@/lib/dates";

/** No máximo tantos bichos desenhados por turma; o número escrito sempre vem inteiro. */
const MAX_ICONS = 12;

const names = (list: { petName: string }[]): string => {
  const all = list.map((p) => p.petName);
  if (all.length <= 4) return all.join(", ").replace(/, ([^,]*)$/, " e $1");
  return `${all.slice(0, 3).join(", ")} e mais ${all.length - 3}`;
};

/** "4 de 5" com limite; "4 pets" quando a turma não tem número definido (não bloqueia nada). */
export const lotText = (used: number, limit: number | null): string =>
  limit === null ? `${used} ${used === 1 ? "pet" : "pets"}` : `${used} de ${limit}`;

/**
 * Lugares do dia no topo da Agenda (quadro 02): creche por turma, cada lugar um cachorro do porte
 * (vaga livre em silhueta), e o hotel em casinhas. Quem não tem turma aparece à parte e se corrige ali.
 */
export function Lugares({ data, onChanged }: { data: TurmasDay; onChanged: (msg: string) => void }) {
  const { daycare, hotel } = data;
  const [aberto, setAberto] = useState(false);
  const cota = (u: number, l: number | null) => (l === null ? `${u}` : `${u}/${l}`);
  const resumo = `Creche ${cota(daycare.used, daycare.limit)} · Hotel ${cota(hotel.used, hotel.limit)}${data.semTurma.length ? ` · ${data.semTurma.length} sem turma` : ""}`;
  const emptyDay = data.day && data.day !== toDay(new Date()) ? "Ninguém nesse dia" : "Ninguém hoje";
  return (
    <section className={`lugares${aberto ? " aberto" : ""}`} aria-label="Lugares do dia" data-testid="lugares">
      {/* Celular: a ocupação vira uma linha que abre e fecha, para a lista de atendimentos aparecer logo. */}
      <button type="button" className="lugares-resumo" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <strong>{resumo}</strong>
        <span>{aberto ? "Fechar" : "Ver lugares"}</span>
      </button>
      <div className="lugares-creche">
        <h2 className="lugares-titulo lugares-creche-titulo">
          <ServiceIcon service="creche" size={22} />
          <span>Creche</span>
          <small>
            {daycare.limit === null
              ? `${daycare.used} ${daycare.used === 1 ? "pet" : "pets"}`
              : `${daycare.used} de ${daycare.limit} lugares`}
          </small>
        </h2>
        <ul className="lugares-turmas">
          {data.turmas.map((t) => {
            const label = TURMA_LABEL[t.turma] as Turma;
            const free = t.limit === null ? 0 : Math.max(0, t.limit - t.used);
            const filled = Math.min(t.used, MAX_ICONS);
            const empty = Math.min(free, Math.max(0, MAX_ICONS - filled));
            return (
              <li key={t.turma} className="lugares-turma">
                <p className="lugares-turma-cab">
                  <strong>{label}</strong>
                  <span>{lotText(t.used, t.limit)}</span>
                </p>
                <div className="lugares-bichos" aria-hidden="true">
                  {Array.from({ length: filled }, (_, i) => (
                    <DogBySize key={`f${i}`} turma={label} height={Math.round(46 * TURMA_SCALE[label])} />
                  ))}
                  {Array.from({ length: empty }, (_, i) => (
                    <DogBySize key={`e${i}`} turma={label} silhouette height={Math.round(46 * TURMA_SCALE[label])} />
                  ))}
                </div>
                <p className="lugares-nomes">{t.pets.length ? names(t.pets) : emptyDay}</p>
              </li>
            );
          })}
        </ul>
        {data.semTurma.length > 0 && (
          <div className="lugares-sem" role="group" aria-label="Pets sem turma">
            <p>
              <strong>Sem turma · {data.semTurma.length}</strong> Informe o peso ou escolha a turma para cada um.
            </p>
            <ul>
              {data.semTurma.map((p) => (
                <li key={p.petId}>
                  <details>
                    <summary>{p.petName}</summary>
                    <TurmaFix petId={p.petId} petName={p.petName} turma={null} weightKg={null} currentSize={null} startOpen onChanged={onChanged} />
                  </details>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="lugares-hotel">
        <h2 className="lugares-titulo lugares-hotel-titulo">
          <ServiceIcon service="hotel" size={22} />
          <span>Hotel</span>
          <small>
            {hotel.limit === null
              ? `${hotel.used} ${hotel.used === 1 ? "pet" : "pets"}`
              : `${hotel.used} de ${hotel.limit} ${hotel.limit === 1 ? "casinha" : "casinhas"}`}
          </small>
        </h2>
        <div className="lugares-casinhas" aria-hidden="true">
          {Array.from({ length: Math.min(hotel.used, MAX_ICONS) }, (_, i) => (
            <ServiceIcon key={`h${i}`} service="hotel" size={28} />
          ))}
          {Array.from(
            { length: hotel.limit === null ? 0 : Math.min(Math.max(0, hotel.limit - hotel.used), MAX_ICONS - Math.min(hotel.used, MAX_ICONS)) },
            (_, i) => (
              <ServiceIcon key={`l${i}`} service="hotel" size={28} color="var(--line)" accent="var(--surface)" />
            ),
          )}
        </div>
        <p className="lugares-nomes">{hotel.pets.length ? names(hotel.pets) : emptyDay}</p>
      </div>
    </section>
  );
}

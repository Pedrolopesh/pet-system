"use client";

import { TURMA_LABEL, type TurmasDay } from "@petsystem/contracts";
import Link from "next/link";
import { useState } from "react";
import { DogBySize, PetPortrait, ServiceIcon, TURMA_SCALE, type Turma } from "@/components/design";
import { TurmaFix } from "./TurmaFix";
import { toDay } from "@/lib/dates";

/** No máximo tantos bichos desenhados por turma; o número escrito sempre vem inteiro. */
const MAX_ICONS = 12;

type Quem = TurmasDay["semTurma"][number];

/** Cada pet do quadro é um chip: retrato de 34 px e nome lado a lado; o chip inteiro abre a ficha. */
function Chips({ pets }: { pets: Quem[] }) {
  return (
    <ul className="lugares-chips">
      {pets.map((p) => (
        <li key={p.petId}>
          <Link className="lugares-chip" href={`/app/clientes/ficha/?id=${p.petId}`}>
            <PetPortrait
              name={p.petName}
              id={p.petId}
              size={34}
              {...(p.species ? { species: p.species } : {})}
              {...(p.breed ? { breed: p.breed } : {})}
            />
            <span>{p.petName}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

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
  // Sem ninguém em nenhuma turma nem no hotel, a frase aparece uma vez só, não cinco vezes.
  const allEmpty = data.turmas.every((t) => t.pets.length === 0) && hotel.pets.length === 0;
  return (
    <section className={`lugares${aberto ? " aberto" : ""}${allEmpty ? " vazio" : ""}`} aria-label="Lugares do dia" data-testid="lugares">
      {/* Celular: a ocupação vira uma linha que abre e fecha, para a lista de atendimentos aparecer logo. */}
      <button type="button" className="lugares-resumo" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <strong>{resumo}</strong>
        <span>{aberto ? "Fechar" : "Ver lugares"}</span>
      </button>
      {allEmpty && <p className="lugares-vazio">{emptyDay}</p>}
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
            const empty = Math.min(free, Math.max(0, MAX_ICONS - Math.min(t.used, MAX_ICONS)));
            return (
              <li key={t.turma} className="lugares-turma">
                <p className="lugares-turma-cab">
                  <strong className="lugares-turma-nome">
                    <DogBySize turma={label} height={Math.round(26 * TURMA_SCALE[label])} />
                    {label}
                  </strong>
                  <span>{lotText(t.used, t.limit)}</span>
                </p>
                <div className="lugares-bichos">
                  {t.pets.length > 0 && <Chips pets={t.pets} />}
                  <div className="lugares-vagas" aria-hidden="true">
                    {Array.from({ length: empty }, (_, i) => (
                      <DogBySize key={`e${i}`} turma={label} silhouette height={Math.round(46 * TURMA_SCALE[label])} />
                    ))}
                  </div>
                </div>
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
                    <TurmaFix
                      petId={p.petId}
                      petName={p.petName}
                      turma={null}
                      weightKg={null}
                      currentSize={null}
                      startOpen
                      onChanged={onChanged}
                    />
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
        <div className="lugares-casinhas">
          {hotel.pets.length > 0 && <Chips pets={hotel.pets} />}
          <div className="lugares-vagas" aria-hidden="true">
            {Array.from(
              { length: hotel.limit === null ? 0 : Math.min(Math.max(0, hotel.limit - hotel.used), MAX_ICONS) },
              (_, i) => (
                <ServiceIcon key={`l${i}`} service="hotel" size={28} color="var(--line)" accent="var(--surface)" />
              ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

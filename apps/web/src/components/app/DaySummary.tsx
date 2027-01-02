"use client";

import type { DiaryMoment, DiarySummary, DiarySummaryFilter, DiarySummaryPet } from "@petsystem/contracts";
import { DIARY_MOMENT_LABELS } from "@petsystem/contracts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PetPortrait } from "@/components/design";
import { EmptyState, Skeletons, StatCard } from "@/components/ui";
import { diaryApi } from "@/lib/api";
import { longDay } from "@/lib/dates";
import { friendly } from "@/lib/messages";

const SIZE_LABEL: Record<string, string> = { filhote: "filhote", pequeno: "pequeno", medio: "médio", grande: "grande" };
const KIND_LABEL: Record<NonNullable<DiarySummaryPet["lastRecordKind"]>, string> = {
  chegada: "chegada",
  foto: "foto",
  video: "vídeo",
  audio: "áudio",
  relato: "relato",
  banho: "início do banho",
};
const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const hora = (iso: string) => HORA.format(new Date(iso)).replace(":", "h");

const momentLabel = (m: DiarySummaryPet["lastMoment"]): string | null =>
  m === null ? null : m === "banho" ? "Banho" : m === "entrada" ? "Entrada" : DIARY_MOMENT_LABELS[m as DiaryMoment];

/** Pets que passam no filtro escolhido. */
export const filterSummary = (pets: DiarySummaryPet[], filter: DiarySummaryFilter): DiarySummaryPet[] =>
  pets.filter((p) => (filter === "sem_relato" ? !p.hasReport : filter === "com_audio" ? p.hasAudio : filter === "banho" ? p.hasBath : true));

/**
 * Resumo do dia por pet (PET-236, tela 04). Todos os números vêm do que a API leu do que foi gravado
 * (chegada, postagens e banho); nada é contado aqui. "Abrir dia" e "Registrar" levam ao mural.
 */
export function DaySummary({ onOpenMural }: { onOpenMural: (registrar: boolean) => void }) {
  const [data, setData] = useState<DiarySummary | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<DiarySummaryFilter>("todos");

  const load = useCallback(
    () =>
      diaryApi.summary().then(
        (s) => {
          setData(s);
          setError("");
        },
        (e) => setError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(
    () =>
      data
        ? {
            todos: data.pets.length,
            sem_relato: filterSummary(data.pets, "sem_relato").length,
            com_audio: filterSummary(data.pets, "com_audio").length,
            banho: filterSummary(data.pets, "banho").length,
          }
        : null,
    [data],
  );

  if (error)
    return (
      <div className="mom-erro" role="alert">
        <p className="error">{error}</p>
        <button type="button" className="btn sm" onClick={() => void load()}>Tentar de novo</button>
      </div>
    );
  if (!data || !counts) return <Skeletons count={3} height={110} />;

  const shown = filterSummary(data.pets, filter);
  const chips: { key: DiarySummaryFilter; label: string }[] = [
    { key: "todos", label: "Todos" },
    { key: "sem_relato", label: "Sem relato" },
    { key: "com_audio", label: "Com áudio" },
    { key: "banho", label: "Banho" },
  ];

  return (
    <div className="resumo-dia">
      <header className="page-head">
        <div>
          <h2>Resumo do dia por pet</h2>
          <p>{longDay(data.day)} · o registro acontece sozinho, ao postar</p>
        </div>
      </header>
      <div className="resumo-kpis">
        <StatCard label="Pets no dia" value={String(data.totals.pets)} hint="creche e hotel" icon="paw" />
        <StatCard label="Com relato" value={String(data.totals.withReport)} hint="passeio, almoço ou banho" icon="camera" tone="ok" index={1} />
        <StatCard label="Sem relato" value={String(data.totals.withoutReport)} hint="precisam de uma postagem" icon="alert" tone="sun" index={2} />
        <StatCard label="Áudios com transcrição" value={String(data.totals.audiosTranscribed)} hint="gerados ao gravar" icon="mic" tone="info" index={3} />
      </div>

      <ul className="diary-chips resumo-filtros" aria-label="Filtrar pets">
        {chips.map((c) => (
          <li key={c.key}>
            <button type="button" className="chip" aria-pressed={filter === c.key} onClick={() => setFilter(c.key)}>
              {c.label} · {counts[c.key]}
            </button>
          </li>
        ))}
      </ul>

      <section className="card panel" aria-labelledby="resumo-pets">
        <h3 id="resumo-pets">Pets de hoje</h3>
        {data.pets.length === 0 ? (
          <EmptyState icon="paw" title="Nenhum pet no dia" text="Quando um pet chegar ou tiver postagem, ele aparece aqui com os registros do dia." />
        ) : shown.length === 0 ? (
          <p className="muted" role="status">Nenhum pet neste filtro.</p>
        ) : (
          <ul className="resumo-lista">
            {shown.map((p) => {
              const tag = momentLabel(p.lastMoment);
              return (
                <li key={p.petId} className="resumo-pet">
                  <PetPortrait name={p.name} id={p.petId} species={p.species} breed={p.breed ?? undefined} size={52} />
                  <div className="resumo-quem">
                    <b>
                      {p.name}
                      {p.breed ? ` · ${p.breed}` : ""}
                    </b>
                    <span className="muted small">
                      {p.lastRecordAt && p.lastRecordKind
                        ? `Último registro: ${hora(p.lastRecordAt)} · ${KIND_LABEL[p.lastRecordKind]}`
                        : "Ainda sem registro hoje"}
                      {p.size ? ` · ${SIZE_LABEL[p.size] ?? p.size}` : ""}
                    </span>
                  </div>
                  <div className="resumo-lado">
                    {tag && <span className="chip-static">{tag}</span>}
                    <span className="num resumo-conta" title={`${p.records} ${p.records === 1 ? "registro" : "registros"} no dia`}>
                      {p.momentsDone} de {p.momentsTotal}
                    </span>
                    <button type="button" className="btn sm quiet" onClick={() => onOpenMural(!p.hasReport)}>
                      {p.hasReport ? "Abrir dia" : "Registrar"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="muted small">Postar uma foto ou áudio já atualiza o estado do pet e o diário. Botão por etapa só quando não há postagem.</p>
      </section>
    </div>
  );
}

"use client";

import type { DiaryMoment, TutorMe, TutorPetDay } from "@petsystem/contracts";
import { DIARY_MOMENT_LABELS, DIARY_MOMENTS } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { PetPortrait } from "@/components/design";
import { MediaGrid } from "@/components/DiaryMedia";
import { Icon } from "@/components/Icon";
import { EmptyState, Skeletons } from "@/components/ui";
import { friendly } from "@/lib/messages";
import { tutorApi } from "@/lib/tutor";

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const DIA = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

/** "10h42" a partir de um instante ISO. */
const hora = (iso: string): string => HORA.format(new Date(iso)).replace(":", "h");

const ETAPAS = [
  { key: "arrivedAt", rotulo: "Entrada" },
  { key: "readyAt", rotulo: "Pronto" },
  { key: "departedAt", rotulo: "Saída" },
] as const;

/**
 * Dia aberto do pet (PET-232, tela 03): o que a creche registrou hoje, agrupado por momento, com a
 * faixa de estado (entrada, pronto, saída). Só leitura; quem publica é a equipe pelo diário.
 */
export function TutorDiaAberto({ slug, pets }: { slug: string; pets: TutorMe["pets"] }) {
  const [petId, setPetId] = useState(pets[0]?.id ?? "");
  const [tentativa, setTentativa] = useState(0);
  // A resposta guarda a chave do pedido: trocar de pet ou tentar de novo volta a "carregando" sem setState no efeito.
  const [res, setRes] = useState<{ key: string; data?: TutorPetDay; failure?: string } | null>(null);
  const key = `${slug}|${petId}|${tentativa}`;
  const atual = res?.key === key ? res : null;
  const data = atual?.data ?? null;
  const failure = atual?.failure ?? "";

  useEffect(() => {
    if (!petId) return;
    let vivo = true;
    tutorApi.diaryDay(slug, petId).then(
      (d) => vivo && setRes({ key, data: d }),
      (e) => vivo && setRes({ key, failure: friendly(e) }),
    );
    return () => {
      vivo = false;
    };
  }, [slug, petId, key]);

  if (pets.length === 0)
    return <EmptyState icon="paw" title="Nenhum pet cadastrado" text="Cadastre seu pet em “Pets e vacinas” para acompanhar o dia dele aqui." />;

  const pet = pets.find((p) => p.id === petId) ?? pets[0]!;
  const relato = data?.posts.filter((p) => !p.moment) ?? [];

  return (
    <section className="dia-aberto" aria-label={`Dia de ${pet.name}`}>
      {pets.length > 1 && (
        <div className="dia-pets" role="tablist" aria-label="Escolher pet">
          {pets.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === petId} className="dia-pet" onClick={() => setPetId(p.id)}>
              <PetPortrait name={p.name} id={p.id} species={p.species} breed={p.breed} size={32} />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <header className="dia-titulo">
        <PetPortrait name={pet.name} id={pet.id} species={pet.species} breed={pet.breed} size={48} />
        <div>
          <h2>Dia de {pet.name}</h2>
          {data && <span className="muted small">{DIA.format(new Date(`${data.day}T12:00:00`))}</span>}
        </div>
      </header>

      {failure ? (
        <EmptyState icon="alert" title="Não deu para abrir o dia" text={failure}>
          <button type="button" className="btn sm" onClick={() => setTentativa((n) => n + 1)}>Tentar de novo</button>
        </EmptyState>
      ) : !data ? (
        <Skeletons count={2} height={140} />
      ) : (
        <>
          <ol className="dia-faixa" aria-label="Estado do dia">
            {ETAPAS.map((e) => {
              const iso = data.status[e.key];
              return (
                <li key={e.key} className={iso ? "feito" : "pendente"}>
                  <span className="dia-etapa-rotulo"><Icon name={iso ? "check" : "clock"} size={16} /> {e.rotulo}</span>
                  <strong>{iso ? hora(iso) : "Pendente"}</strong>
                </li>
              );
            })}
          </ol>

          {data.posts.length === 0 ? (
            <EmptyState icon="camera" title="Ainda não tem fotos hoje" text={`Quando a creche registrar o dia de ${pet.name}, os relatos, fotos e vídeos aparecem aqui.`} />
          ) : (
            <>
              {DIARY_MOMENTS.map((m: DiaryMoment) => {
                const posts = data.posts.filter((p) => p.moment === m);
                if (posts.length === 0) return null;
                return (
                  <section key={m} className="card panel dia-grupo" aria-label={DIARY_MOMENT_LABELS[m]}>
                    <h3>{DIARY_MOMENT_LABELS[m]}</h3>
                    {posts.map((p) => (
                      <article key={p.id} className="tutor-post">
                        {p.media.length > 0 && <MediaGrid media={p.media} />}
                        {p.caption && <p className="diary-caption">{p.caption}</p>}
                        <small className="muted">{hora(p.createdAt)}</small>
                      </article>
                    ))}
                  </section>
                );
              })}
              {relato.length > 0 && (
                <section className="card panel dia-grupo" aria-label="Relato do dia">
                  <h3>Relato do dia</h3>
                  {relato.map((p) => (
                    <article key={p.id} className="tutor-post">
                      {p.media.length > 0 && <MediaGrid media={p.media} />}
                      {p.caption && <p className="diary-caption">{p.caption}</p>}
                      <small className="muted">{hora(p.createdAt)}</small>
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

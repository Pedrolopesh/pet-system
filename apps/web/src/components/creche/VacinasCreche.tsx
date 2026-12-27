"use client";

import type { PetFilter, PetList, PetListItem } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/Icon";
import { PetPortrait } from "@/components/design";
import { Skeletons } from "@/components/ui";
import { crecheApi } from "@/lib/api";
import { brDate } from "@/lib/clinic";
import { friendly } from "@/lib/messages";

/** Filtros por situação da vacina (PET-155): nenhum é de pacote. */
export const VACINA_FILTERS: [PetFilter, string][] = [
  ["todos", "Todas"],
  ["vacina_vencida", "Vencidas"],
  ["vacina_30", "Vencem em 30 dias"],
  ["vacina_em_dia", "Em dia"],
  ["vacina_sem_registro", "Sem carteira"],
];

const EMPTY: Partial<Record<PetFilter, string>> = {
  vacina_vencida: "Nenhuma vacina vencida",
  vacina_30: "Nenhuma vacina vence nos próximos 30 dias",
  vacina_em_dia: "Nenhum pet com todas as vacinas em dia",
  vacina_sem_registro: "Todos os pets têm carteira de vacina",
};

const tone = (s: PetListItem["vaccine"]) =>
  s.state === "vencida" ? "danger" : s.state === "vence_em_breve" ? "warn" : s.state === "sem_registro" ? "" : "ok";

/** Qual vacina e quando: "Antirrábica venceu em 10/12", "V10 vence em 05/01" ou "Sem data de reforço". */
export function vacinaQuando(v: PetListItem["vaccine"]): { vacina: string; quando: string } {
  if (v.state === "sem_registro") return { vacina: "Sem carteira", quando: "Nenhuma vacina registrada" };
  if (!v.vaccine || !v.dueDay) return { vacina: "Todas em dia", quando: "Sem reforço marcado" };
  return { vacina: v.vaccine, quando: `${v.days !== null && v.days < 0 ? "Venceu" : "Vence"} em ${brDate(v.dueDay)}` };
}

export function VacinasCreche({ extra }: { extra?: ReactNode }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<PetFilter>("vacina_vencida");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PetList | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(
    () =>
      crecheApi.pets(term, filter, page).then(
        (d) => (setData(d), setError("")),
        (e) => setError(friendly(e)),
      ),
    [term, filter, page],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const label = VACINA_FILTERS.find(([f]) => f === filter)?.[1] ?? "";

  return (
    <div className="cr vac">
      <PageHeader
        title="Vacinas"
        subtitle={
          data
            ? `${data.counts.vacina_vencida} com vacina vencida e ${data.counts.vacina_30} vencendo em 30 dias, de ${data.allPets} pets.`
            : undefined
        }
      />
      <div className="search cr-find">
        <Icon name="search" size={18} />
        <input
          className="input"
          type="search"
          placeholder="Buscar por pet, tutor ou telefone"
          aria-label="Buscar por pet, tutor ou telefone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      <div className="cr-chips" role="group" aria-label="Filtros de vacina">
        {VACINA_FILTERS.map(([f, text]) => (
          <button
            key={f}
            type="button"
            className={`cr-chip${filter === f ? " on" : ""}`}
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              setPage(1);
            }}
          >
            {text} <b>{data ? (data.counts[f] ?? 0) : "–"}</b>
          </button>
        ))}
      </div>
      {data && (
        <h3 className="vac-titulo">
          {filter === "todos" ? "Todas as vacinas" : label} · {data.total} {data.total === 1 ? "pet" : "pets"}
        </h3>
      )}
      {!data && !error ? (
        <Skeletons count={4} height={72} />
      ) : data && data.items.length === 0 ? (
        <div className="cr-empty-box">
          <strong>{term ? "Nenhum pet encontrado" : (EMPTY[filter] ?? "Nenhum pet cadastrado ainda")}</strong>
          <p>{term ? "Mude a busca ou o filtro." : "Escolha Todas para ver a lista completa."}</p>
        </div>
      ) : (
        data && (
          <ul className="vac-lista" aria-label="Vacinas dos pets">
            {data.items.map((p) => {
              const { vacina, quando } = vacinaQuando(p.vaccine);
              const alerta = p.vaccine.state === "vencida" || p.vaccine.state === "vence_em_breve";
              return (
                <li key={p.petId}>
                  <Link className="vac-card" href={`/app/clientes/ficha/?id=${p.petId}`}>
                    <PetPortrait name={p.name} id={p.petId} species={p.species} breed={p.breed} size={52} />
                    <span className="vac-quem">
                      <strong>{p.name}</strong>
                      <small>{p.tutorName}</small>
                    </span>
                    <span className="vac-qual">
                      <span className="vac-vacina">{vacina}</span>
                      <small>{quando}</small>
                    </span>
                    <i className={`cr-pill ${tone(p.vaccine)}`}>
                      {alerta && <Icon name="alert" size={13} />}
                      {p.vaccine.state === "vencida" && p.vaccine.days !== null
                        ? `Vencida há ${Math.abs(p.vaccine.days)} ${Math.abs(p.vaccine.days) === 1 ? "dia" : "dias"}`
                        : p.vaccine.state === "vence_em_breve"
                          ? "Vence em breve"
                          : p.vaccine.state === "sem_registro"
                            ? "Sem carteira"
                            : "Em dia"}
                    </i>
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      )}
      {data && data.total > 0 && (
        <footer className="cr-pager">
          <span>
            Página {data.page} de {pages}
          </span>
          <span>
            <button type="button" className="btn ghost" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
              Anterior
            </button>{" "}
            <button type="button" className="btn ghost" disabled={page >= pages} onClick={() => setPage((n) => n + 1)}>
              Próxima
            </button>
          </span>
        </footer>
      )}
      {extra}
    </div>
  );
}

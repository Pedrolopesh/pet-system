"use client";

import type { HojeSearchHit } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { crecheApi } from "@/lib/api";

/** Campo de busca de pet (ou tutor) que devolve o pet escolhido. Usado nas gavetas da creche. */
export function PetPicker({ label = "Pet", onPick }: { label?: string; onPick: (hit: HojeSearchHit) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<HojeSearchHit[]>([]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const t = setTimeout(() => crecheApi.busca(q).then(setHits, () => setHits([])), 250);
    return () => clearTimeout(t);
  }, [query]);
  const shown = query.trim().length < 2 ? [] : hits;

  return (
    <label className="field cr-picker">
      <span>{label}</span>
      <input
        className="input"
        type="search"
        placeholder="Buscar pet ou tutor"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
      />
      {query.trim().length >= 2 && (
        <ul className="cr-hits inline" role="listbox">
          {shown.length === 0 && <li className="cr-hit-empty">Nenhum pet encontrado.</li>}
          {shown.map((h) => (
            <li key={h.petId}>
              <button
                type="button"
                onClick={() => {
                  onPick(h);
                  setQuery("");
                }}
              >
                <strong>{h.petName}</strong>
                <small>{[h.breed, h.tutorName].filter(Boolean).join(" · ")}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}

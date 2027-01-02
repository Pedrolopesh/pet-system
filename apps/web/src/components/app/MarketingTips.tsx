"use client";

import { TIP_SEGMENT_LABELS, type MarketingTips as Tips, type TipSegment } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Skeletons } from "@/components/ui";
import { marketingApi } from "@/lib/api";
import { friendly } from "@/lib/messages";

/**
 * Dica da semana (PET-17): biblioteca fixa do produto, uma dica por semana. Os dois botões só abrem
 * sites da Meta em outra aba; o app não publica, não impulsiona e não chama a Meta.
 */
export function MarketingTips() {
  const [tips, setTips] = useState<Tips | null>(null);
  const [error, setError] = useState("");
  const [segment, setSegment] = useState<TipSegment | undefined>(undefined);

  useEffect(() => {
    marketingApi.tips(segment).then(setTips, (e) => setError(friendly(e)));
  }, [segment]);

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!tips) return <Skeletons count={1} height={160} />;

  return (
    <section className="card panel" aria-label="Dica da semana">
      <header>
        <h3>Dica da semana</h3>
        <span className="badge">
          {tips.current.week} de {tips.total}
        </span>
      </header>
      <div className="stack">
        {tips.segments.length > 1 && (
          <div className="swatches" role="radiogroup" aria-label="Segmento da dica">
            {tips.segments.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={tips.segment === s}
                className={`btn${tips.segment === s ? "" : " ghost"}`}
                onClick={() => setSegment(s)}
              >
                {TIP_SEGMENT_LABELS[s]}
              </button>
            ))}
          </div>
        )}
        <div>
          <strong>{tips.current.title}</strong>
          <p>{tips.current.text}</p>
        </div>
        <div className="row-actions">
          <a className="btn" href={tips.links.instagram} target="_blank" rel="noopener noreferrer">
            <Icon name="camera" size={16} /> Abrir o Instagram
          </a>
          <a className="btn ghost" href={tips.links.adsManager} target="_blank" rel="noopener noreferrer">
            <Icon name="chart" size={16} /> Abrir o Gerenciador de Anúncios
          </a>
        </div>
        <p className="muted small">
          Os botões abrem o site da Meta em outra aba. O Pet System não publica nem impulsiona por você.
        </p>
        {tips.previous.length > 0 && (
          <details>
            <summary className="btn quiet">Dicas anteriores ({tips.previous.length})</summary>
            <ul className="members">
              {tips.previous.map((t) => (
                <li key={t.title}>
                  <Icon name="sparkle" size={18} />
                  <div className="who">
                    <strong>{t.title}</strong>
                    <small className="muted">{t.text}</small>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

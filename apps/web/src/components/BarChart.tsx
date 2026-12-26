"use client";

import { useState, type CSSProperties } from "react";
import { type DayPoint } from "@petsystem/contracts";
import { brl, dayLabel } from "@/lib/format";

/** Barras de receita por dia. Passe o mouse (ou toque) para ver o valor. */
export function BarChart({ points, height = 200 }: { points: DayPoint[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.revenue));
  // Em períodos longos o rótulo leva o mês (dd/mm) e aparecem menos rótulos, para caberem em 320 px.
  const longRange = points.length > 31;
  const step = Math.max(1, Math.ceil(points.length / (longRange ? 6 : 8)));
  const active = hover ?? points.length - 1;
  const current = points[active];

  return (
    <figure className="chart" style={{ "--h": `${height}px` } as CSSProperties}>
      {current && (
        <figcaption className="tip">
          <strong className="num">{brl(current.revenue)}</strong>
          <span>
            {dayLabel(current.day)} · {current.sales} {current.sales === 1 ? "venda" : "vendas"}
          </span>
        </figcaption>
      )}
      <div className="bars" role="img" aria-label={`Receita por dia nos últimos ${points.length} dias`} onMouseLeave={() => setHover(null)}>
        {points.map((p, i) => (
          <button
            key={p.day}
            type="button"
            className={`bar${i === active ? " on" : ""}`}
            style={{ "--v": p.revenue / max, "--i": i } as CSSProperties}
            aria-label={`${dayLabel(p.day)}: ${brl(p.revenue)}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onClick={() => setHover(i)}
          >
            <span />
          </button>
        ))}
      </div>
      <div className="axis" aria-hidden="true">
        {points.map((p, i) => (
          <span key={p.day} style={{ visibility: (points.length - 1 - i) % step === 0 ? "visible" : "hidden" }}>
            <i>{longRange ? `${p.day.slice(8, 10)}/${p.day.slice(5, 7)}` : dayLabel(p.day).split(" ")[1]}</i>
          </span>
        ))}
      </div>
    </figure>
  );
}

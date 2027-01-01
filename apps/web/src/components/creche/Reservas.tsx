"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { CalendarioCreche } from "./Calendario";
import { PedidosCreche } from "./Pedidos";
import { VagasDaSemana } from "./ReservasVagas";
import { VagasCreche } from "./Vagas";
import { VagasPorDia } from "./VagasPorDia";

export type AbaReservas = "pedidos" | "vagas" | "calendario";
export const ABAS_RESERVAS: { key: AbaReservas; rotulo: string }[] = [
  { key: "pedidos", rotulo: "Pedidos" },
  { key: "vagas", rotulo: "Vagas por dia" },
  { key: "calendario", rotulo: "Calendário" },
];

/** Computador = a partir de 961 px, o mesmo corte das telas da creche. */
function useComputador(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 961px)");
    const sync = () => setOn(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return on;
}

/** Hoje em Brasília (UTC-3), no formato AAAA-MM-DD. */
export const hojeBrasilia = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/**
 * Reservas (ESTILO-A2 05 e A3 04): três abas. Cada aba mostra uma seção por vez. No computador, Pedidos mostra a fila; as
 * vagas por dia e dos dias fechados; no celular, os pedidos viram os cartões completos (ESTILO-A4 04).
 */
export function ReservasCreche({
  aba: inicial = "pedidos",
  vista = "semana",
}: {
  aba?: AbaReservas;
  /** Vagas: "semana" (Agenda de vagas) ou "dia" (limites e exceções por dia), sem repetir uma à outra. */
  vista?: "semana" | "dia";
}) {
  const [aba, setAba] = useState<AbaReservas>(inicial);
  const computador = useComputador();
  const [today] = useState(hojeBrasilia);
  return (
    <div className="cr rv">
      <PageHeader title="Reservas" subtitle="Pedidos para confirmar e vagas por dia.">
        <div className="segmented rv-abas" role="tablist" aria-label="Reservas">
          {ABAS_RESERVAS.map((a) => (
            <button
              key={a.key}
              type="button"
              role="tab"
              id={`rv-aba-${a.key}`}
              aria-selected={aba === a.key}
              aria-controls="rv-painel"
              onClick={() => setAba(a.key)}
            >
              {a.rotulo}
            </button>
          ))}
        </div>
      </PageHeader>
      <div id="rv-painel" role="tabpanel" aria-labelledby={`rv-aba-${aba}`} className="rv-painel">
        {aba === "pedidos" &&
          (computador ? (
            <div className="rv-embutido">
              <PedidosCreche fila />
            </div>
          ) : (
            <div className="rv-embutido">
              <PedidosCreche />
            </div>
          ))}
        {aba === "vagas" && (
          <div className="rv-embutido">
            {vista === "dia" ? (
              <VagasPorDia />
            ) : (
              <>
                <VagasDaSemana today={today} semana={false} />
                <VagasCreche />
              </>
            )}
          </div>
        )}
        {aba === "calendario" && (
          <div className="rv-embutido">
            <CalendarioCreche />
          </div>
        )}
      </div>
    </div>
  );
}

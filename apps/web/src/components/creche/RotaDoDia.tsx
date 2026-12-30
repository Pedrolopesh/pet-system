"use client";

import type { TransportLeg, TransportRoute, TransportStop, TransportStopStatus } from "@petsystem/contracts";
import { TRANSPORT_DEFAULTS } from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { PetPortrait } from "@/components/design";
import { Icon } from "@/components/Icon";
import { Skeletons } from "@/components/ui";
import { transportApi } from "@/lib/api";
import { toDay, localIso, minutesOf } from "@/lib/dates";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const LEGS: { leg: TransportLeg; title: string; window: (r: TransportRoute) => string }[] = [
  { leg: "ida", title: "Ida", window: (r) => `${r.settings.pickupStart}–${r.settings.pickupEnd}` },
  { leg: "volta", title: "Volta", window: (r) => `${r.settings.returnStart}–${r.settings.returnEnd}` },
];

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const fmtTime = (iso: string | null) => (iso ? TIME.format(new Date(iso)) : null);

const MARK_LABEL: Record<TransportLeg, { done: string; status: Exclude<TransportStopStatus, "pendente"> }> = {
  ida: { done: "Peguei", status: "peguei" },
  volta: { done: "Entreguei", status: "entreguei" },
};

/**
 * Previsão de uma parada na ordem nova, igual à regra da API: âncora na última
 * parada concluída (peguei/entreguei) da ordem nova, senão no início da janela;
 * pulada não é âncora e não tem previsão. Só para mostrar a linha de soltar.
 */
export function previewAt(
  stops: TransportStop[],
  newOrderIds: string[],
  targetId: string,
  leg: TransportLeg,
  route: TransportRoute,
): string | null {
  const byId = new Map(stops.map((s) => [s.id, s]));
  const ordered = newOrderIds.map((id) => byId.get(id)).filter((s): s is TransportStop => !!s);
  const target = byId.get(targetId);
  if (!target) return null;
  if (target.status === "peguei" || target.status === "entreguei") return fmtTime(target.actualAt);
  if (target.status === "pulada") return null;
  const windowStart = leg === "ida" ? route.settings.pickupStart : route.settings.returnStart;
  let anchorPosition = 1;
  let anchorTime = new Date(localIso(route.day, minutesOf(windowStart))).getTime();
  const targetIndex = ordered.findIndex((s) => s.id === target.id);
  ordered.slice(0, targetIndex).forEach((s, i) => {
    if ((s.status === "peguei" || s.status === "entreguei") && s.actualAt) {
      anchorPosition = i + 1;
      anchorTime = new Date(s.actualAt).getTime();
    }
  });
  const minutes = anchorTime + (targetIndex + 1 - anchorPosition) * route.settings.minutesPerStop * 60_000;
  // Formata no fuso do navegador, igual ao resto da tela: hhmm sobre o epoch
  // extrairia a hora em UTC e adiantaria a previsão em 3 horas no Brasil.
  return TIME.format(new Date(minutes));
}

export function RotaDoDia() {
  const toast = useToast();
  const [day] = useState(() => toDay(new Date()));
  const [routes, setRoutes] = useState<Partial<Record<TransportLeg, TransportRoute>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ leg: TransportLeg; index: number } | null>(null);

  const load = useCallback(() => {
    Promise.all([transportApi.route(day, "ida"), transportApi.route(day, "volta")]).then(
      ([ida, volta]) => {
        // Resposta incompleta (ex.: servidor mais antigo) não derruba a tela.
        const ok = (r: TransportRoute): TransportRoute => ({
          ...r,
          settings: { ...TRANSPORT_DEFAULTS, ...(r.settings ?? {}) },
          stops: Array.isArray(r.stops) ? r.stops : [],
        });
        setRoutes({ ida: ok(ida), volta: ok(volta) });
        setError("");
        setLoading(false);
      },
      (e) => {
        setError(friendly(e));
        setLoading(false);
      },
    );
  }, [day]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = (route: TransportRoute) => setRoutes((all) => ({ ...all, [route.leg]: route }));

  async function mark(leg: TransportLeg, stop: TransportStop, status: Exclude<TransportStopStatus, "pendente">) {
    if (busyId) return;
    setBusyId(stop.id);
    try {
      apply(await transportApi.markStop(stop.id, status));
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function reorder(leg: TransportLeg, route: TransportRoute, newOrderIds: string[]) {
    setBusyId("__reorder__");
    try {
      apply(await transportApi.reorder(day, leg, newOrderIds));
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusyId(null);
      setDraggingId(null);
      setDrop(null);
    }
  }

  const legs = LEGS.map((l) => ({ ...l, route: routes[l.leg] })).filter(
    (l): l is typeof l & { route: TransportRoute } => !!l.route,
  );
  const hasStops = legs.some((l) => l.route.stops.length > 0);

  return (
    <div className="cr rota-dia">
      <header className="rota-dia-topo">
        <div>
          <h1>Rota do dia</h1>
          <p>Só hoje, sem escolher outra data. Arraste para mudar a ordem e marque as paradas.</p>
        </div>
        <button
          type="button"
          className="btn ghost"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            void load();
          }}
        >
          Atualizar
        </button>
      </header>

      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {loading && !legs.length && <Skeletons count={2} height={160} />}

      {!loading && !error && !hasStops && (
        <section className="card panel rota-sem-transporte" data-testid="rota-sem-transporte">
          <h2>Sem transporte hoje</h2>
          <p>Nenhum pet com transporte hoje. Quando houver busca ou entrega, a rota aparece aqui.</p>
          <p className="rota-resumo">0 buscas · 0 entregas hoje</p>
        </section>
      )}

      {!loading && hasStops && (
        <div className="rota-pernas">
          {legs
            .filter((l) => l.route.stops.length > 0)
            .map(({ leg, title, window, route }) => (
              <LegColumn
                key={leg}
                leg={leg}
                title={title}
                windowText={window(route)}
                route={route}
                busyId={busyId}
                draggingId={draggingId}
                drop={drop}
                onDragStart={(id) => setDraggingId(id)}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDrop(null);
                }}
                onDropAt={(index) => setDrop({ leg, index })}
                onDrop={(newOrderIds) => void reorder(leg, route, newOrderIds)}
                onMark={(stop, status) => void mark(leg, stop, status)}
              />
            ))}
        </div>
      )}
    </div>
  );
}

function LegColumn({
  leg,
  title,
  windowText,
  route,
  busyId,
  draggingId,
  drop,
  onDragStart,
  onDragEnd,
  onDropAt,
  onDrop,
  onMark,
}: {
  leg: TransportLeg;
  title: string;
  windowText: string;
  route: TransportRoute;
  busyId: string | null;
  draggingId: string | null;
  drop: { leg: TransportLeg; index: number } | null;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDropAt: (index: number) => void;
  onDrop: (newOrderIds: string[]) => void;
  onMark: (stop: TransportStop, status: Exclude<TransportStopStatus, "pendente">) => void;
}) {
  const stops = route.stops ?? [];
  const dropHere = drop?.leg === leg ? drop.index : null;

  const move = (fromId: string, toIndex: number) => {
    const ids = stops.map((s) => s.id);
    const from = ids.indexOf(fromId);
    if (from < 0 || toIndex < 0 || toIndex >= ids.length || from === toIndex) return;
    ids.splice(from, 1);
    ids.splice(toIndex, 0, fromId);
    onDrop(ids);
  };

  const previewFor = (index: number) => {
    if (!draggingId || dropHere !== index) return null;
    const ids = stops.map((s) => s.id);
    const from = ids.indexOf(draggingId);
    if (from < 0) return null;
    ids.splice(from, 1);
    ids.splice(Math.min(index, ids.length), 0, draggingId);
    const t = previewAt(stops, ids, draggingId, leg, route);
    return t ? `Solte aqui: previsão ${t}` : "Solte aqui";
  };

  return (
    <section className="card panel rota-perna" aria-labelledby={`rota-${leg}`}>
      <header>
        <h2 id={`rota-${leg}`}>
          {title} <span className="muted">{windowText}</span>
        </h2>
        {route.suggested && <span className="badge info">Ordem sugerida</span>}
      </header>
      <ol className="rota-lista">
        {stops.map((stop, i) => {
          const preview = previewFor(i);
          const done = stop.status === "peguei" || stop.status === "entreguei";
          const time = done ? fmtTime(stop.actualAt) : stop.status === "pulada" ? null : fmtTime(stop.estimatedAt);
          return (
            <li
              key={stop.id}
              className={`rota-parada${draggingId === stop.id ? " arrastando" : ""}`}
              draggable
              onDragStart={() => onDragStart(stop.id)}
              onDragEnd={onDragEnd}
              onDragOver={(e) => {
                e.preventDefault();
                onDropAt(i);
              }}
              onDrop={() => {
                if (draggingId) {
                  const ids = stops.map((s) => s.id);
                  const from = ids.indexOf(draggingId);
                  ids.splice(from, 1);
                  ids.splice(Math.min(i, ids.length), 0, draggingId);
                  onDrop(ids);
                }
              }}
            >
              {preview && (
                <div className="rota-soltar" role="status">
                  {preview}
                </div>
              )}
              <span className="rota-numero num" aria-hidden="true">
                {i + 1}
              </span>
              <PetPortrait name={stop.petName} id={stop.id} species={stop.species} size={44} />
              <div className="rota-quem">
                <strong>{stop.petName}</strong>
                <small>{stop.clientName}</small>
                <small>{stop.address || "Sem endereço"}</small>
              </div>
              <div className="rota-acoes">
                {time && (
                  <span className={`rota-hora num${stop.late ? " atrasada" : ""}`}>
                    {done ? `Marcado às ${time}` : `Previsão ${time}`}
                  </span>
                )}
                {stop.status === "pulada" && <span className="badge gray">Pulada</span>}
                {stop.late && !done && <span className="badge danger">Atrasada</span>}
                {stop.warn && !done && <span className="badge warn">Fim da rota</span>}
                {stop.status === "pendente" && (
                  <>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busyId !== null}
                      onClick={() => onMark(stop, MARK_LABEL[leg].status)}
                    >
                      {MARK_LABEL[leg].done}
                    </button>
                    <button
                      type="button"
                      className="btn sm ghost"
                      disabled={busyId !== null}
                      onClick={() => onMark(stop, "pulada")}
                    >
                      Pulada
                    </button>
                  </>
                )}
                <span className="rota-mover">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Mover ${stop.petName} para cima`}
                    disabled={i === 0 || busyId !== null}
                    onClick={() => move(stop.id, i - 1)}
                  >
                    <span style={{ transform: "rotate(180deg)", display: "inline-flex" }}>
                      <Icon name="chevron" size={16} />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Mover ${stop.petName} para baixo`}
                    disabled={i === stops.length - 1 || busyId !== null}
                    onClick={() => move(stop.id, i + 1)}
                  >
                    <Icon name="chevron" size={16} />
                  </button>
                </span>
              </div>
            </li>
          );
        })}
        <li
          className="rota-fim"
          onDragOver={(e) => {
            e.preventDefault();
            onDropAt(stops.length);
          }}
          onDrop={() => {
            if (draggingId) {
              const ids = stops.map((s) => s.id);
              ids.splice(ids.indexOf(draggingId), 1);
              ids.push(draggingId);
              onDrop(ids);
            }
          }}
        >
          {dropHere === stops.length && draggingId && (
            <div className="rota-soltar" role="status">
              {previewAt(stops, [...stops.map((s) => s.id).filter((id) => id !== draggingId), draggingId], draggingId, leg, route) ??
                "Solte aqui"}
            </div>
          )}
        </li>
      </ol>
    </section>
  );
}

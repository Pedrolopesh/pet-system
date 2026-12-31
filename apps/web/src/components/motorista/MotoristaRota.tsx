"use client";

import type { DriverRouteToday, TransportLeg, TransportRoute, TransportStop } from "@petsystem/contracts";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { PetPortrait } from "@/components/design";
import { friendly } from "@/lib/messages";
import { driverApi, mapsUrl } from "@/lib/motorista";

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const hhmm = (iso: string | null) => (iso ? TIME.format(new Date(iso)) : "");

const LEG: Record<TransportLeg, { title: string; done: string; doneTag: string; status: "peguei" | "entreguei" }> = {
  ida: { title: "Ida", done: "Peguei", doneTag: "Pegou", status: "peguei" },
  volta: { title: "Volta", done: "Entreguei", doneTag: "Entregou", status: "entreguei" },
};

const isDone = (s: TransportStop) => s.status === "peguei" || s.status === "entreguei";

/**
 * Rota do motorista no celular (PET-170, telas 06 a 09): início do dia, ida, volta e volta toda
 * entregue. Um toque por parada; cada toque grava a hora real e a previsão é refeita no servidor.
 * Sem internet o toque não grava e a parada continua pendente.
 */
export function MotoristaRota({
  token,
  initial,
  onExpired,
}: {
  token: string;
  initial: DriverRouteToday;
  onExpired: () => void;
}) {
  const [routes, setRoutes] = useState<Record<TransportLeg, TransportRoute>>({ ida: initial.ida, volta: initial.volta });
  const goEarly = routes.ida.settings.goEarly;
  const idaDone = routes.ida.stops.length > 0 && routes.ida.stops.every((s) => s.status !== "pendente");
  const [leg, setLeg] = useState<TransportLeg>(idaDone && routes.volta.stops.length > 0 ? "volta" : "ida");
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [skipping, setSkipping] = useState<TransportStop | null>(null);
  const [reason, setReason] = useState("");

  const route = routes[leg];
  const stops = [...route.stops].sort((a, b) => a.position - b.position);
  const pending = stops.filter((s) => s.status === "pendente");
  const marked = stops.some((s) => s.status !== "pendente");
  const allDone = stops.length > 0 && pending.length === 0;
  const total = stops.length;
  // Tela 06: começo do dia, antes de sair e de marcar qualquer parada da ida.
  const showStart = leg === "ida" && !started && !route.departedAt && !marked && total > 0;

  async function run(action: () => Promise<TransportRoute>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await action();
      setRoutes((all) => ({ ...all, [next.leg]: next }));
      return true;
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401) onExpired();
      setError(friendly(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const depart = async () => {
    if (await run(() => driverApi.depart(token, leg))) setStarted(true);
  };
  const mark = (stop: TransportStop) => void run(() => driverApi.mark(token, stop.id, LEG[leg].status));
  async function confirmSkip() {
    if (!skipping || !reason.trim()) return;
    const ok = await run(() => driverApi.mark(token, skipping.id, "pulada", reason.trim()));
    if (ok) {
      setSkipping(null);
      setReason("");
    }
  }

  const tabs = (
    <div className="mot-abas" role="tablist" aria-label="Perna da rota">
      {(["ida", "volta"] as const).map((l) => (
        <button
          key={l}
          type="button"
          role="tab"
          aria-selected={leg === l}
          className={`mot-aba${leg === l ? " on" : ""}`}
          onClick={() => setLeg(l)}
        >
          {LEG[l].title}
          <span className="num">{routes[l].stops.length}</span>
        </button>
      ))}
    </div>
  );

  if (routes.ida.stops.length === 0 && routes.volta.stops.length === 0) {
    return (
      <section aria-label="Rota do dia">
        <h1>Rota do dia</h1>
        <p className="muted">Olá, {initial.driverName}.</p>
        <div className="card motorista-vazio">
          <Icon name="calendar" size={24} />
          <strong>Sem rota hoje</strong>
          <p>Quando a creche montar a rota, as paradas aparecem aqui.</p>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Rota do dia" className="mot-rota">
      <h1>{showStart ? "Início do dia" : allDone && leg === "volta" ? "Volta · tudo entregue" : `${LEG[leg].title} em andamento`}</h1>
      <p className="muted">Olá, {initial.driverName}.</p>
      {tabs}

      {showStart && (
        <div className="card mot-inicio">
          <strong>
            Hoje: {routes.ida.stops.length} {routes.ida.stops.length === 1 ? "pet" : "pets"} para buscar, janela das{" "}
            {route.settings.pickupStart} às {route.settings.pickupEnd}
          </strong>
          <p>
            Quando sair da creche, toque no botão. Ele só guarda a hora da saída: a rota continua livre e a previsão não muda.
          </p>
          <button type="button" className="btn lg" disabled={busy} onClick={() => void depart()}>
            <Icon name="clock" size={18} /> {busy ? "Gravando..." : "Saí da creche"}
          </button>
          <button type="button" className="btn lg ghost" onClick={() => setStarted(true)}>
            Ver a rota
          </button>
        </div>
      )}

      {error && (
        <div className="motorista-erro" role="alert">
          <Icon name="alert" size={18} />
          <p>{error}</p>
        </div>
      )}

      {!showStart && (
        <>
          {route.departedAt && (
            <p className="badge info mot-saida">
              <Icon name="check" size={14} /> Saiu da creche às {hhmm(route.departedAt)}
            </p>
          )}
          {!goEarly && !allDone && (
            <div className="card motorista-aviso mot-travada" role="status">
              <strong>Ordem travada pela creche</strong>
              <p>Siga a ordem da lista: a próxima parada é a única com botão.</p>
            </div>
          )}
          {allDone && (
            <div className="card motorista-aviso mot-fim" role="status">
              <strong>{leg === "volta" ? "Todos entregues" : "Ida concluída"}</strong>
              <p>
                {leg === "volta"
                  ? "Bom trabalho! Confira abaixo a lista das paradas."
                  : "Todas as paradas da ida estão marcadas. Siga para a volta quando for a hora."}
              </p>
            </div>
          )}
          <ol className="mot-lista">
            {stops.map((stop, i) => {
              const firstPending = pending[0]?.id === stop.id;
              const canMark = stop.status === "pendente" && (goEarly || firstPending);
              return (
                <li key={stop.id} className={`card mot-parada${firstPending ? " proxima" : ""}${stop.status === "pulada" ? " pulada" : ""}`}>
                  <div className="mot-info">
                    <span className="mot-num num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <PetPortrait name={stop.petName} id={stop.id} species={stop.species} size={44} />
                    <div className="mot-quem">
                      <strong>{stop.petName}</strong>
                      <small>{stop.clientName}</small>
                      {stop.address ? (
                        <a className="mot-endereco" href={mapsUrl(stop.address)} target="_blank" rel="noopener noreferrer">
                          <Icon name="link" size={16} /> {stop.address}
                        </a>
                      ) : (
                        <small>Sem endereço</small>
                      )}
                    </div>
                  </div>
                  <div className="mot-estado">
                    {isDone(stop) && (
                      <span className="badge ok">
                        <Icon name="check" size={14} /> {LEG[leg].doneTag} às {hhmm(stop.actualAt)}
                      </span>
                    )}
                    {stop.status === "pulada" && (
                      <span className="badge gray">Pulada{stop.skipReason ? `: ${stop.skipReason}` : ""}</span>
                    )}
                    {stop.status === "pendente" && stop.estimatedAt && (
                      <span className={`badge ${stop.late ? "danger" : "info"}`}>Previsão {hhmm(stop.estimatedAt)}</span>
                    )}
                    {firstPending && <span className="badge warn">Próxima</span>}
                  </div>
                  {stop.status === "pendente" && (
                    <div className="mot-acoes">
                      {canMark && (
                        <button type="button" className="btn lg" disabled={busy} onClick={() => mark(stop)}>
                          {!firstPending && goEarly ? `Ir antes: ${LEG[leg].done}` : LEG[leg].done}
                        </button>
                      )}
                      {canMark && (
                        <button
                          type="button"
                          className="btn lg ghost"
                          disabled={busy}
                          aria-label={`Pular parada de ${stop.petName}`}
                          onClick={() => {
                            setError("");
                            setSkipping(stop);
                          }}
                        >
                          Pular
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {total === 0 && (
            <div className="card motorista-vazio">
              <Icon name="calendar" size={24} />
              <strong>Sem paradas na {LEG[leg].title.toLowerCase()}</strong>
              <p>Nenhum pet com transporte nesta perna hoje.</p>
            </div>
          )}
        </>
      )}

      <Modal
        open={skipping !== null}
        title="Pular parada"
        onClose={() => {
          setSkipping(null);
          setReason("");
        }}
        footer={
          <button type="button" className="btn lg" disabled={busy || !reason.trim()} onClick={() => void confirmSkip()}>
            {busy ? "Gravando..." : "Pular parada"}
          </button>
        }
      >
        <p>
          {skipping ? `${skipping.petName} (${skipping.clientName}) não será ${leg === "ida" ? "buscado" : "entregue"} agora.` : ""} Conte o que houve:
          a creche vai ler o motivo.
        </p>
        <label className="field">
          <span>Motivo</span>
          <textarea
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: ninguém atendeu o interfone"
            autoFocus
          />
        </label>
        {error && skipping && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </Modal>
    </section>
  );
}

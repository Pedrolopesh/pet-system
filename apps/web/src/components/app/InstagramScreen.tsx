"use client";

import type { Client, InstagramQueueItem, InstagramStatus } from "@petsystem/contracts";
import {
  INSTAGRAM_ALERT_AFTER_MINUTES,
  INSTAGRAM_MAX_INTERVAL_MINUTES,
  INSTAGRAM_MIN_INTERVAL_MINUTES,
  INSTAGRAM_STATE_LABELS,
} from "@petsystem/contracts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MediaGrid } from "@/components/DiaryMedia";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { EmptyState, Skeletons } from "@/components/ui";
import { clientsApi, instagramApi } from "@/lib/api";
import { when } from "@/lib/format";
import { filterPets, petOptions, staleCount } from "@/lib/instagram";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

/** Tempos prontos de busca; a API aceita de 30 minutos a 12 horas. */
const INTERVALS = [60, 120, 240, 480, 720];

export const hours = (minutes: number): string =>
  minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;

const stateTone = (state: InstagramStatus["state"]): "ok" | "warn" | "danger" | "gray" =>
  state === "ativa" ? "ok" : state === "erro" ? "danger" : state === "desconectada" ? "gray" : "warn";

/**
 * Tela "Instagram" da creche (PET-13): a conexão com a conta Business, a fila "para marcar" e o
 * alerta dos itens parados há mais de 2h. Só a dona conecta e desconecta; os demais papéis veem a
 * tela em modo somente leitura. Cores e marca vêm dos tokens do tema (trocáveis por creche).
 */
export function InstagramScreen() {
  const toast = useToast();
  const [status, setStatus] = useState<InstagramStatus | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [busy, setBusy] = useState(false);
  const [toMark, setToMark] = useState<InstagramQueueItem | null>(null);
  const [toDisconnect, setToDisconnect] = useState(false);
  const options = useMemo(() => petOptions(clients), [clients]);
  const petName = (petId: string): string => options.find((p) => p.id === petId)?.name ?? "o pet";

  const load = useCallback(() => instagramApi.status().then(setStatus, (e) => toast(friendly(e), "error")), [toast]);
  useEffect(() => {
    void load();
    clientsApi.list("").then(setClients, () => undefined);
  }, [load]);

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast(done);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <div className="instagram"><Skeletons count={3} height={140} /></div>;
  const stale = staleCount(status.queue);
  const intervalOptions = [...new Set([...INTERVALS, status.intervalMinutes])]
    .filter((m) => m >= INSTAGRAM_MIN_INTERVAL_MINUTES && m <= INSTAGRAM_MAX_INTERVAL_MINUTES)
    .sort((a, b) => a - b);

  return (
    <div className="instagram">
      <section className="card panel rise instagram-connection" aria-labelledby="instagram-conexao">
        <header className="instagram-head">
          <div>
            <h3 id="instagram-conexao">Conexão com o Instagram</h3>
            <p className="muted small">
              A creche conecta a conta Business da creche pelo login da Meta. O sistema busca stories e posts e
              guarda a foto aqui até a equipe marcar o pet; o tutor vê no diário do app.
            </p>
          </div>
          <div className="instagram-state">
            {!status.canEdit && <span className="badge gray">Só a dona conecta</span>}
            <span className={`badge ${stateTone(status.state)}`} data-testid="instagram-state">
              {INSTAGRAM_STATE_LABELS[status.state]}
            </span>
            {status.canEdit && (
              <>
                <button className="btn" disabled={busy} onClick={() => act(() => instagramApi.connect(), "Conexão registrada.")}>
                  Conectar
                </button>
                {status.state !== "desconectada" && (
                  <button className="btn quiet" disabled={busy} onClick={() => setToDisconnect(true)}>
                    Desconectar
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {status.state === "aguardando_aprovacao" && (
          <p className="notice-inline" role="status">
            Aguardando aprovação da Meta. Enquanto isso, as fotos e vídeos do dia entram pelo diário da creche.
          </p>
        )}
        {status.state === "erro" && (
          <p className="notice-inline danger" role="alert">
            A busca parou: {status.lastSyncError ?? "a Meta não respondeu"}. A dona pode reconectar.
          </p>
        )}
        {status.state === "desconectada" && (
          <p className="muted small">Ainda não conectamos o Instagram desta creche.</p>
        )}

        {status.canEdit && (
          <div className="instagram-sync">
            <label className="field">
              <span>Buscar a cada</span>
              <select
                className="select"
                aria-label="Intervalo de busca"
                disabled={busy}
                value={status.intervalMinutes}
                onChange={(e) =>
                  act(() => instagramApi.setSettings(Number(e.target.value)), `Busca a cada ${hours(Number(e.target.value))}.`)
                }
              >
                {intervalOptions.map((m) => (
                  <option key={m} value={m}>
                    {hours(m)}
                  </option>
                ))}
              </select>
            </label>
            <small className="muted">
              {status.lastSyncAt ? `Última busca ${when(status.lastSyncAt)}.` : "Ainda não rodou busca nesta creche."}
            </small>
          </div>
        )}
      </section>

      <section className="card panel rise instagram-queue-panel" aria-labelledby="instagram-fila">
        <header className="instagram-head">
          <div>
            <h3 id="instagram-fila">Para marcar</h3>
            <p className="muted small">Marque o pet de cada post. Só depois de marcado o tutor vê no diário.</p>
          </div>
          {stale > 0 && (
            <span className="badge danger" role="alert" data-testid="instagram-alerta">
              <Icon name="alert" size={14} /> {stale} {stale === 1 ? "item parado" : "itens parados"} há mais de{" "}
              {INSTAGRAM_ALERT_AFTER_MINUTES / 60}h
            </span>
          )}
        </header>
        {status.queue.length === 0 ? (
          <EmptyState icon="camera" title="Nada na fila" text="Quando a Meta aprovar, os stories e posts entram aqui para marcar." />
        ) : (
          <ul className="instagram-queue">
            {status.queue.map((item) => (
              <li key={item.id} className={`instagram-item${item.stale ? " stale" : ""}`}>
                {item.media.length > 0 ? (
                  <MediaGrid media={item.media} small />
                ) : (
                  <span className="instagram-thumb" aria-hidden="true" />
                )}
                <div className="instagram-item-text">
                  <span className="badge gray">{item.kind === "story" ? "Story" : "Post"}</span>
                  <small className="muted">
                    {item.publishedAt ? `Publicado ${when(item.publishedAt)}` : "Sem data"} · entrou {when(item.importedAt)}
                  </small>
                  {item.caption && <p className="instagram-caption">{item.caption}</p>}
                  {item.stale && (
                    <small className="error">Parado na fila há mais de {INSTAGRAM_ALERT_AFTER_MINUTES / 60}h</small>
                  )}
                </div>
                <div className="row-actions">
                  <button className="btn sm" disabled={busy} onClick={() => setToMark(item)}>
                    <Icon name="paw" size={16} /> Marcar pet
                  </button>
                  {status.canEdit && (
                    <button
                      className="btn sm quiet"
                      disabled={busy}
                      aria-label={`Descartar ${item.kind}`}
                      onClick={() => act(() => instagramApi.dismiss(item.id), "Item descartado. Ele não vai para o diário.")}
                    >
                      <Icon name="trash" size={16} /> Descartar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {toMark && (
        <MarkPet
          item={toMark}
          pets={options}
          onClose={() => setToMark(null)}
          onDone={(petId) => act(() => instagramApi.mark(toMark.id, petId), `Marcado com ${petName(petId)}. O tutor vê no diário.`)}
        />
      )}

      <Modal
        open={toDisconnect}
        title="Desconectar o Instagram?"
        onClose={() => setToDisconnect(false)}
        footer={
          <>
            <button className="btn quiet" onClick={() => setToDisconnect(false)}>
              Cancelar
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={() =>
                act(async () => instagramApi.disconnect(), "Instagram desconectado.").then(() => setToDisconnect(false))
              }
            >
              Desconectar
            </button>
          </>
        }
      >
        <p>A busca para e o acesso é invalidado. Os itens já importados e os posts no diário ficam como estão.</p>
      </Modal>
    </div>
  );
}

function MarkPet({
  item,
  pets,
  onClose,
  onDone,
}: {
  item: InstagramQueueItem;
  pets: ReturnType<typeof petOptions>;
  onClose: () => void;
  onDone: (petId: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => filterPets(pets, q), [pets, q]);

  return (
    <Modal open title="Marcar o pet deste post" onClose={onClose}>
      <div className="instagram-mark">
        <MediaGrid media={item.media} small />
        {item.caption && <p className="instagram-caption">{item.caption}</p>}
        <label className="field">
          <span>Pet</span>
          <input
            className="input"
            type="search"
            placeholder="Buscar pet ou tutor"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar pet ou tutor"
          />
        </label>
        <ul className="instagram-pets">
          {shown.map((p) => (
            <li key={p.id}>
              <button className="btn ghost sm" type="button" onClick={() => void onDone(p.id)}>
                {p.name} <small className="muted">{p.tutor}</small>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="muted small">Nenhum pet encontrado.</li>}
        </ul>
      </div>
    </Modal>
  );
}
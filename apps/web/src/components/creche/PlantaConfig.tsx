"use client";

import {
  DEFAULT_ROOMS,
  MAX_ROOMS,
  MAX_ROOM_SLOTS,
  ROOM_KINDS,
  ROOM_KIND_LABEL,
  TURMAS,
  TURMA_LABEL,
  type PlantaRoom,
  type RoomKind,
  type TurmaId,
} from "@petsystem/contracts";
import { useState } from "react";
import { ActionButton, Drawer } from "./Drawer";
import { Icon } from "@/components/Icon";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const slug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || "comodo";

/** Chave nova que não repete nenhuma das que já existem. */
export function newKey(name: string, taken: string[]): string {
  const base = slug(name);
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

const hasTurmas = (k: RoomKind) => k === "patio" || k === "turma";

/** Cômodos da planta: a creche parte do modelo pronto e troca nome, tipo, lugares e turmas. */
export function PlantaConfigDrawer({
  open,
  rooms,
  custom,
  onClose,
  onSaved,
}: {
  open: boolean;
  rooms: PlantaRoom[];
  custom: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<PlantaRoom[]>(rooms.length ? rooms : DEFAULT_ROOMS);
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<PlantaRoom>) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const names = draft.map((r) => r.name.trim().toLowerCase());
  const dup = names.some((n, i) => names.indexOf(n) !== i);
  const emptyName = draft.some((r) => !r.name.trim());
  const tooMany = draft.some((r) => (r.capacity ?? 0) > MAX_ROOM_SLOTS);
  const invalid = emptyName || dup || draft.length === 0 || tooMany;
  const [askReset, setAskReset] = useState(false);

  async function save() {
    if (busy || invalid) return;
    setBusy(true);
    try {
      await crecheApi.savePlanta({ rooms: draft.map((r) => ({ ...r, name: r.name.trim() })) });
      onSaved("Cômodos salvos.");
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (busy) return;
    setBusy(true);
    try {
      await crecheApi.resetPlanta();
      setAskReset(false);
      onSaved("A planta voltou ao modelo pronto.");
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Configurar cômodos"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={invalid} onClick={save}>
            Salvar cômodos
          </ActionButton>
        </>
      }
    >
      <p className="planta-config-dica">
        {custom ? "Estes são os cômodos da sua creche." : "Você está usando o modelo pronto. Troque o que precisar."} Os lugares são o
        que cabe de cada vez; o hotel sem número usa as vagas de hospedagem.
      </p>
      <ul className="planta-config-lista">
        {draft.map((r, i) => (
          <li key={r.key}>
            <label className="field">
              <span>Nome do cômodo</span>
              <input className="input" value={r.name} maxLength={30} onChange={(e) => set(i, { name: e.target.value })} />
            </label>
            <div className="cr-two">
              <label className="field">
                <span>Tipo</span>
                <select
                  className="input"
                  value={r.kind}
                  onChange={(e) => {
                    const kind = e.target.value as RoomKind;
                    set(i, { kind, ...(hasTurmas(kind) ? {} : { turmas: [] }) });
                  }}
                >
                  {ROOM_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {ROOM_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              {r.kind !== "recepcao" && r.kind !== "consultorio" && (
                <label className="field">
                  <span>Lugares</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={MAX_ROOM_SLOTS}
                    inputMode="numeric"
                    placeholder="Sem número"
                    value={r.capacity ?? ""}
                    aria-invalid={(r.capacity ?? 0) > MAX_ROOM_SLOTS || undefined}
                    onChange={(e) => set(i, { capacity: e.target.value === "" ? null : Math.max(0, Math.trunc(Number(e.target.value))) })}
                  />
                  {(r.capacity ?? 0) > MAX_ROOM_SLOTS ? (
                    <small className="cr-error" role="alert">
                      O máximo é {MAX_ROOM_SLOTS} lugares por cômodo. Digite {MAX_ROOM_SLOTS} ou menos.
                    </small>
                  ) : (
                    <small>Até {MAX_ROOM_SLOTS} lugares</small>
                  )}
                </label>
              )}
            </div>
            {hasTurmas(r.kind) && (
              <fieldset className="cr-choices planta-turmas">
                <legend>Turmas que ficam aqui</legend>
                {TURMAS.map((t: TurmaId) => (
                  <label key={t} className={r.turmas.includes(t) ? "on" : ""}>
                    <input
                      type="checkbox"
                      checked={r.turmas.includes(t)}
                      onChange={(e) => set(i, { turmas: e.target.checked ? [...r.turmas, t] : r.turmas.filter((x) => x !== t) })}
                    />
                    <span>
                      <strong>{TURMA_LABEL[t]}</strong>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <button
              type="button"
              className="btn ghost planta-remover"
              disabled={draft.length === 1}
              aria-label={`Remover ${r.name || "cômodo"}`}
              onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
            >
              <Icon name="trash" size={18} /> Remover {r.name || "cômodo"}
            </button>
          </li>
        ))}
      </ul>
      {dup && (
        <p className="cr-error" role="alert">
          Dois cômodos com o mesmo nome. Troque um deles.
        </p>
      )}
      {emptyName && (
        <p className="cr-error" role="alert">
          Todo cômodo precisa de nome. Preencha o nome em branco para salvar.
        </p>
      )}
      {tooMany && (
        <p className="cr-error" role="alert">
          Algum cômodo passa de {MAX_ROOM_SLOTS} lugares. Ajuste o campo Lugares para salvar.
        </p>
      )}
      {askReset && (
        <div className="cr-alert warn" role="alertdialog" aria-label="Voltar ao modelo pronto">
          <div>
            <strong>Voltar ao modelo pronto?</strong>
            <p>Os cômodos que você configurou são apagados e a planta usa o modelo da creche padrão.</p>
          </div>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setAskReset(false)}>
            Manter meus cômodos
          </button>
          <button type="button" className="btn" disabled={busy} onClick={reset}>
            Sim, voltar ao modelo
          </button>
        </div>
      )}
      <div className="planta-config-acoes">
        <button
          type="button"
          className="btn ghost"
          disabled={draft.length >= MAX_ROOMS}
          onClick={() =>
            setDraft((d) => [
              ...d,
              { key: newKey("Novo cômodo", d.map((r) => r.key)), name: `Cômodo ${d.length + 1}`, kind: "turma", capacity: null, turmas: [] },
            ])
          }
        >
          <Icon name="plus" size={18} /> Adicionar cômodo
        </button>
        {custom && (
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setAskReset(true)}>
            Voltar ao modelo pronto
          </button>
        )}
      </div>
    </Drawer>
  );
}

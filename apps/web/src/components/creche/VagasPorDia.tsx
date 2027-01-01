"use client";

import type { CapacityException, CapacitySettings } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Skeletons } from "@/components/ui";
import { capacityApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { parseLimit, saveLimits } from "@/lib/limit";
import { RULES_TEXTS } from "@/lib/rules-texts";
import { useServicos } from "@/lib/servicos";
import { useSession } from "@/lib/session";
import { hasCreche } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** Vazio = sem limite; texto não vira 0 (devolve undefined e o aviso é mostrado antes de salvar). */
const num = (v: string): number | null | undefined => {
  const p = parseLimit(v, "");
  return p.ok ? p.value : undefined;
};
const LIMIT_LABELS = ["Vagas de creche", "Vagas de hotel", "Lugares da van"];
function firstLimitProblem(values: string[]): string | null {
  for (const [i, v] of values.entries()) {
    const p = parseLimit(v, LIMIT_LABELS[i] ?? "Campo");
    if (!p.ok) return p.message;
  }
  return null;
}
const show = (n: number | null) => (n === null ? "" : String(n));

type Ex = { id: string | null; day: string; daycare: string; boarding: string; van: string; note: string };

export function VagasPorDia() {
  const toast = useToast();
  const { can, me } = useSession();
  const servicos = useServicos();
  const canEdit = can("manageShop");
  const [settings, setSettings] = useState<CapacitySettings | null>(null);
  const [form, setForm] = useState({ daycare: "", boarding: "", van: "" });
  const [list, setList] = useState<CapacityException[]>([]);
  const [ex, setEx] = useState<Ex | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      Promise.all([capacityApi.settings(), capacityApi.exceptions()]).then(
        ([st, l]) => {
          setSettings(st);
          setForm({
            daycare: show(st.daycareCapacity),
            boarding: show(st.boardingCapacity),
            van: show(st.transportSeats),
          });
          setList(l);
          setError("");
        },
        (e) => setError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings() {
    const problem = firstLimitProblem([form.daycare, form.boarding, form.van]);
    if (problem) {
      toast(problem, "error");
      return;
    }
    setBusy(true);
    try {
      const saved = await saveLimits({
        daycareCapacity: num(form.daycare) ?? null,
        boardingCapacity: num(form.boarding) ?? null,
        transportSeats: num(form.van) ?? null,
      });
      if (!saved) return;
      toast("Limites salvos.", "ok");
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  async function saveEx() {
    if (!ex) return;
    const problem = firstLimitProblem([ex.daycare, ex.boarding, ex.van]);
    if (problem) {
      toast(problem, "error");
      return;
    }
    setBusy(true);
    try {
      const body = {
        daycareCapacity: num(ex.daycare) ?? null,
        boardingCapacity: num(ex.boarding) ?? null,
        transportSeats: num(ex.van) ?? null,
        note: ex.note,
      };
      if (ex.id) await capacityApi.updateException(ex.id, body);
      else await capacityApi.createException({ day: ex.day, ...body });
      toast("Exceção salva.", "ok");
      setEx(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  async function del(id: string) {
    try {
      await capacityApi.deleteException(id);
      toast("Exceção removida.", "ok");
      setEx(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    }
  }
  const chip = (label: string, n: number | null) =>
    n === null ? null : (
      <i key={label} className={`cr-pill ${n === 0 ? "danger" : ""}`}>
        {n === 0 ? `${label} fechada` : `${label} ${n}`}
      </i>
    );

  return (
    <div className="cr">
      <PageHeader title="Vagas por dia" subtitle="Quantos pets cabem em cada dia, a van e o encaixe">
        {canEdit && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => setEx({ id: null, day: "", daycare: "", boarding: "", van: "", note: "" })}
          >
            Nova exceção
          </button>
        )}
      </PageHeader>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!settings ? (
        <Skeletons count={3} height={90} />
      ) : (
        <div className="cr-grid-2">
          <section className="cr-card">
            <h3>Limites de todo dia</h3>
            <p className="cr-sub">Vale para todos os dias, menos as exceções ao lado. Vazio = sem limite.</p>
            <div className="cr-two">
              {servicos.creche && (<label className="field">
                <span>Vagas de creche</span>
                <input
                  className="input"
                  inputMode="numeric"
                  disabled={!canEdit}
                  value={form.daycare}
                  onChange={(e) => setForm({ ...form, daycare: e.target.value })}
                />
              </label>)}
              {servicos.hotel && (<label className="field">
                <span>Vagas de hotel</span>
                <input
                  className="input"
                  inputMode="numeric"
                  disabled={!canEdit}
                  value={form.boarding}
                  onChange={(e) => setForm({ ...form, boarding: e.target.value })}
                />
              </label>)}
            </div>
            <label className="field">
              <span>Lugares na van</span>
              <input
                className="input"
                inputMode="numeric"
                disabled={!canEdit}
                value={form.van}
                onChange={(e) => setForm({ ...form, van: e.target.value })}
              />
            </label>
            <p className="cr-sub">Acima do limite, o encaixe só vale com a confirmação do dono ou gerente.</p>
            {canEdit && (
              <Link className="cr-link rules-link" href="/app/configuracoes/#regras">
                Mudar o teto de encaixe em{" "}
                {hasCreche(me?.shop.businessTypes) ? RULES_TEXTS.crecheTitle : RULES_TEXTS.title}
              </Link>
            )}
            {canEdit && (
              <ActionButton busy={busy} onClick={() => void saveSettings()}>
                Salvar limites
              </ActionButton>
            )}
          </section>
          <aside className="cr-card">
            <h3>Exceções</h3>
            <p className="cr-sub">Dias diferentes do padrão</p>
            {list.length === 0 && <p className="cr-sub">Nenhuma exceção cadastrada.</p>}
            {list.map((e) => (
              <div key={e.id} className="cal-item vp-ex">
                <span className="vp-ex-txt">
                  <strong>{dm(e.day)}</strong>
                  <small>{e.note || "Sem observação"}</small>
                  <span className="tq-checks">
                    {chip("Creche", e.daycareCapacity)}
                    {servicos.hotel && chip("Hotel", e.boardingCapacity)}
                    {chip("Van", e.transportSeats)}
                  </span>
                </span>
                {canEdit && (
                  <button
                    type="button"
                    className="btn ghost sm vp-ex-alterar"
                    onClick={() =>
                      setEx({
                        id: e.id,
                        day: e.day,
                        daycare: show(e.daycareCapacity),
                        boarding: show(e.boardingCapacity),
                        van: show(e.transportSeats),
                        note: e.note,
                      })
                    }
                  >
                    Editar
                  </button>
                )}
              </div>
            ))}
          </aside>
        </div>
      )}
      <Drawer
        open={!!ex}
        title={ex?.id ? `Exceção de ${dm(ex.day)}` : "Nova exceção"}
        onClose={() => setEx(null)}
        footer={
          ex && (
            <>
              {ex.id && (
                <button type="button" className="btn ghost danger-text" onClick={() => void del(ex.id!)}>
                  Remover
                </button>
              )}
              <button type="button" className="btn ghost" onClick={() => setEx(null)}>
                Cancelar
              </button>
              <ActionButton busy={busy} disabled={!ex.day} onClick={() => void saveEx()}>
                Salvar exceção
              </ActionButton>
            </>
          )
        }
      >
        {ex && (
          <div className="tq-stack">
            {!ex.id && (
              <label className="field">
                <span>Dia</span>
                <input
                  className="input"
                  type="date"
                  value={ex.day}
                  onChange={(e) => setEx({ ...ex, day: e.target.value })}
                />
              </label>
            )}
            <div className="cr-two">
              {servicos.creche && (<label className="field">
                <span>Creche</span>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="padrão"
                  value={ex.daycare}
                  onChange={(e) => setEx({ ...ex, daycare: e.target.value })}
                />
              </label>)}
              {servicos.hotel && (<label className="field">
                <span>Hotel</span>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="padrão"
                  value={ex.boarding}
                  onChange={(e) => setEx({ ...ex, boarding: e.target.value })}
                />
              </label>)}
            </div>
            <label className="field">
              <span>Lugares na van</span>
              <input
                className="input"
                inputMode="numeric"
                placeholder="padrão"
                value={ex.van}
                onChange={(e) => setEx({ ...ex, van: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Motivo</span>
              <input
                className="input"
                maxLength={200}
                value={ex.note}
                onChange={(e) => setEx({ ...ex, note: e.target.value })}
              />
            </label>
            <p className="cr-sub">
              0 fecha a creche (ou a van) no dia. Vazio usa o limite de todo dia. O limite não pode ficar abaixo das
              reservas já feitas.
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}

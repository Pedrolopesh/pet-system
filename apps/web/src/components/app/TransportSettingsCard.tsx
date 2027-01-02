"use client";

import type { Shop, TransportOrderRole, TransportSettingsInput } from "@petsystem/contracts";
import { TRANSPORT_DEFAULTS, TRANSPORT_ORDER_ROLES } from "@petsystem/contracts";
import { useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { accountApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const ROLE_LABEL: Record<TransportOrderRole, string> = {
  dono: "Dono",
  gerente: "Gerente",
  motorista: "Motorista",
};

type Form = {
  pickupStart: string;
  pickupEnd: string;
  returnStart: string;
  returnEnd: string;
  minutesPerStop: string;
  warnStops: string;
  lateMinutes: string;
  orderRoles: TransportOrderRole[];
  emailWithoutPush: boolean;
  goEarly: boolean;
};

const toForm = (shop: Shop): Form => ({
  pickupStart: shop.transportPickupStart ?? TRANSPORT_DEFAULTS.pickupStart,
  pickupEnd: shop.transportPickupEnd ?? TRANSPORT_DEFAULTS.pickupEnd,
  returnStart: shop.transportReturnStart ?? TRANSPORT_DEFAULTS.returnStart,
  returnEnd: shop.transportReturnEnd ?? TRANSPORT_DEFAULTS.returnEnd,
  minutesPerStop: String(shop.transportMinutesPerStop ?? TRANSPORT_DEFAULTS.minutesPerStop),
  warnStops: String(shop.transportWarnStops ?? TRANSPORT_DEFAULTS.warnStops),
  lateMinutes: String(shop.transportLateMinutes ?? TRANSPORT_DEFAULTS.lateMinutes),
  orderRoles: [...(shop.transportOrderRoles ?? TRANSPORT_DEFAULTS.orderRoles)],
  emailWithoutPush: shop.transportEmailWithoutPush ?? TRANSPORT_DEFAULTS.emailWithoutPush,
  goEarly: shop.transportGoEarly ?? TRANSPORT_DEFAULTS.goEarly,
});

const parseIntIn = (raw: string, min: number, max: number): number | null => {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
};

/** Transporte da creche (PET-192): janelas, ritmo, aviso e quem muda a ordem. Só dono e gerente editam. */
export function TransportSettingsCard({
  shop,
  canEdit,
  onSaved,
  open = true,
  onToggle,
}: {
  shop: Shop;
  canEdit: boolean;
  onSaved: () => Promise<void> | void;
  open?: boolean;
  onToggle?: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => toForm(shop));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const minutesPerStop = parseIntIn(form.minutesPerStop, 1, 120);
  const warnStops = parseIntIn(form.warnStops, 1, 20);
  const lateMinutes = parseIntIn(form.lateMinutes, 0, 120);
  const badPickup = form.pickupStart !== "" && form.pickupEnd !== "" && form.pickupStart >= form.pickupEnd;
  const badReturn = form.returnStart !== "" && form.returnEnd !== "" && form.returnStart >= form.returnEnd;
  const valid =
    !badPickup &&
    !badReturn &&
    minutesPerStop !== null &&
    warnStops !== null &&
    lateMinutes !== null &&
    form.orderRoles.length >= 1;

  const body: TransportSettingsInput = {
    pickupStart: form.pickupStart,
    pickupEnd: form.pickupEnd,
    returnStart: form.returnStart,
    returnEnd: form.returnEnd,
    minutesPerStop: minutesPerStop ?? 0,
    warnStops: warnStops ?? 0,
    lateMinutes: lateMinutes ?? 0,
    orderRoles: form.orderRoles,
    emailWithoutPush: form.emailWithoutPush,
    goEarly: form.goEarly,
  };

  const summaryOf = (f: Form): [string, string][] => [
    ["Busca", `${f.pickupStart}–${f.pickupEnd}`],
    ["Entrega", `${f.returnStart}–${f.returnEnd}`],
    ["Minutos por parada", `${f.minutesPerStop} min`],
    ["Aviso quando faltarem paradas", `${f.warnStops} ${Number(f.warnStops) === 1 ? "parada" : "paradas"}`],
    ["Atraso de aviso", `${f.lateMinutes} min`],
    ["Quem pode mudar a ordem", f.orderRoles.map((r) => ROLE_LABEL[r]).join(", ") || "nenhum"],
    ["Sem push, mandar por e-mail", f.emailWithoutPush ? "Sim" : "Não"],
    ["Ir antes (motorista marca fora da ordem)", f.goEarly ? "Ligado" : "Ordem travada"],
  ];
  const summary = summaryOf(form);
  const before = summaryOf(toForm(shop));
  const changes = summary
    .map(([label, value], i) => ({ label, value, was: before[i]?.[1] ?? "" }))
    .filter((row) => row.value !== row.was);

  async function confirmSave() {
    setBusy(true);
    setError("");
    try {
      await accountApi.updateTransport(body);
      setConfirming(false);
      await onSaved();
      toast("Transporte salvo.");
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  function askSave(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setError("");
    setConfirming(true);
  }

  const toggleRole = (role: TransportOrderRole) =>
    setForm((f) => ({
      ...f,
      orderRoles: f.orderRoles.includes(role)
        ? f.orderRoles.filter((r) => r !== role)
        : [...f.orderRoles, role],
    }));

  const header = onToggle ? (
    <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
      <span className="acc-title">
        <h3>Transporte</h3>
        <p className="muted small">Horários da busca e da entrega, ritmo da rota e quem pode mudar a ordem.</p>
      </span>
      <Icon name="chevron" size={18} />
    </button>
  ) : (
    <div>
      <h3>Transporte</h3>
      <p className="muted small">Horários da busca e da entrega, ritmo da rota e quem pode mudar a ordem.</p>
    </div>
  );

  return (
    <section className="card panel rise" id="transporte">
      <header>{header}</header>
      {open && (
        <>
          {shop.isDemo && (
            <p className="muted small">Na demonstração estas configurações ficam travadas, para a rota continuar funcionando para todo mundo.</p>
          )}
          <form className="form-grid" onSubmit={askSave} noValidate>
            <label className="field">
              <span>Busca começa às</span>
              <input className="input" type="time" disabled={!canEdit} value={form.pickupStart} aria-invalid={badPickup} onChange={(e) => setForm({ ...form, pickupStart: e.target.value })} />
            </label>
            <label className="field">
              <span>Busca termina às</span>
              <input className="input" type="time" disabled={!canEdit} value={form.pickupEnd} aria-invalid={badPickup} onChange={(e) => setForm({ ...form, pickupEnd: e.target.value })} />
              {badPickup && <small className="error">O fim da busca precisa ser depois do início.</small>}
            </label>
            <label className="field">
              <span>Entrega começa às</span>
              <input className="input" type="time" disabled={!canEdit} value={form.returnStart} aria-invalid={badReturn} onChange={(e) => setForm({ ...form, returnStart: e.target.value })} />
            </label>
            <label className="field">
              <span>Entrega termina às</span>
              <input className="input" type="time" disabled={!canEdit} value={form.returnEnd} aria-invalid={badReturn} onChange={(e) => setForm({ ...form, returnEnd: e.target.value })} />
              {badReturn && <small className="error">O fim da entrega precisa ser depois do início.</small>}
            </label>
            <label className="field">
              <span>Minutos por parada</span>
              <input className="input" type="number" min={1} max={120} inputMode="numeric" disabled={!canEdit} value={form.minutesPerStop} aria-invalid={minutesPerStop === null} onChange={(e) => setForm({ ...form, minutesPerStop: e.target.value })} />
              {minutesPerStop === null && <small className="error">Use um número inteiro de 1 a 120.</small>}
            </label>
            <label className="field">
              <span>Aviso quando faltarem paradas</span>
              <input className="input" type="number" min={1} max={20} inputMode="numeric" disabled={!canEdit} value={form.warnStops} aria-invalid={warnStops === null} onChange={(e) => setForm({ ...form, warnStops: e.target.value })} />
              {warnStops === null && <small className="error">Use um número inteiro de 1 a 20.</small>}
            </label>
            <label className="field">
              <span>Atraso de aviso (minutos)</span>
              <input className="input" type="number" min={0} max={120} inputMode="numeric" disabled={!canEdit} value={form.lateMinutes} aria-invalid={lateMinutes === null} onChange={(e) => setForm({ ...form, lateMinutes: e.target.value })} />
              {lateMinutes === null && <small className="error">Use um número inteiro de 0 a 120.</small>}
            </label>
            <fieldset className="field full" disabled={!canEdit}>
              <legend>Quem pode mudar a ordem</legend>
              <div className="chips">
                {TRANSPORT_ORDER_ROLES.map((role) => (
                  <button
                    key={role}
                    type="button"
                    className="chip"
                    aria-pressed={form.orderRoles.includes(role)}
                    onClick={() => toggleRole(role)}
                  >
                    {form.orderRoles.includes(role) && <Icon name="check" size={16} />}
                    {ROLE_LABEL[role]}
                  </button>
                ))}
              </div>
              {form.orderRoles.length === 0 && <small className="error">Escolha pelo menos um papel.</small>}
            </fieldset>
            <label className="check-row full">
              <input type="checkbox" disabled={!canEdit} checked={form.emailWithoutPush} onChange={(e) => setForm({ ...form, emailWithoutPush: e.target.checked })} />
              Sem push, mandar por e-mail
            </label>
            <label className="check-row full">
              <input type="checkbox" disabled={!canEdit} checked={form.goEarly} onChange={(e) => setForm({ ...form, goEarly: e.target.checked })} />
              Ir antes: o motorista pode marcar uma parada fora da ordem
            </label>
            {error && <p className="error full" role="alert">{error}</p>}
            {canEdit && (
              <div className="full form-actions">
                <button className="btn" disabled={busy || !valid}>{busy ? "Salvando..." : "Salvar"}</button>
              </div>
            )}
          </form>
          <Modal
            open={confirming}
            title="Confira antes de salvar"
            onClose={() => setConfirming(false)}
            footer={
              <>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => setConfirming(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn" disabled={busy} onClick={confirmSave}>
                  {busy ? "Salvando..." : "Confirmar"}
                </button>
              </>
            }
          >
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <p className="muted small">
              {changes.length === 0
                ? "Você não mudou nada. As respostas continuam como estão."
                : `Você mudou ${changes.length} de ${summary.length} respostas. As outras ficam como estão.`}
            </p>
            {changes.map((row) => (
              <section key={row.label} className="card" aria-label={`Mudou: ${row.label}`}>
                <strong>{row.label}</strong>
                <p>
                  {row.was} <Icon name="chevron" size={14} /> <strong>{row.value}</strong>
                </p>
              </section>
            ))}
            <div className="rules-summary">
              <ul>
                {summary.map(([label, value]) => (
                  <li key={label}>
                    {label}: <strong>{value}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </Modal>
        </>
      )}
    </section>
  );
}

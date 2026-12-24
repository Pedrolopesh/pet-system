"use client";

import { VACCINE_REMINDER_RANGES, type VaccineReminderSettings } from "@petsystem/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { vaccineRemindersApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { VACCINE_REMINDER_TEXTS as T } from "@/lib/vaccine-reminder-texts";

type NumberField = keyof typeof VACCINE_REMINDER_RANGES;
type Form = { enabled: boolean } & Record<NumberField, string>;

const FIELDS: NumberField[] = ["daysBefore", "repeatDays"];

const toForm = (s: VaccineReminderSettings): Form => ({
  enabled: s.enabled,
  daysBefore: String(s.daysBefore),
  repeatDays: String(s.repeatDays),
});

/** Valor inteiro dentro da faixa do contrato, ou null. */
function parse(field: NumberField, raw: string): number | null {
  const { min, max } = VACCINE_REMINDER_RANGES[field];
  const n = /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  return n >= min && n <= max ? n : null;
}

/** Bloco da tela Vacinas: liga e desliga, antecedência e repetição. Só dono e gerente. */
export function AvisosDeVacina() {
  const toast = useToast();
  const { me, can } = useSession();
  const canEdit = can("manageShop");
  const demo = Boolean(me?.shop.isDemo);
  const [saved, setSaved] = useState<VaccineReminderSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!canEdit) return;
    vaccineRemindersApi.get().then(
      (s) => {
        setSaved(s);
        setForm(toForm(s));
      },
      () => setError(T.loadError),
    );
  }, [canEdit]);

  if (!canEdit) return null;

  const daysBefore = form ? parse("daysBefore", form.daysBefore) : null;
  const repeatDays = form ? parse("repeatDays", form.repeatDays) : null;
  const valid = daysBefore !== null && repeatDays !== null;
  const changed =
    !!saved &&
    !!form &&
    (form.enabled !== saved.enabled || daysBefore !== saved.daysBefore || repeatDays !== saved.repeatDays);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form || daysBefore === null || repeatDays === null) return;
    setBusy(true);
    setError("");
    try {
      const next = await vaccineRemindersApi.update({ enabled: form.enabled, daysBefore, repeatDays });
      setSaved(next);
      setForm(toForm(next));
      toast(T.saved, "ok");
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cr-card" aria-label={T.title}>
      <header>
        <div>
          <h3>{T.title}</h3>
          <p>{T.subtitle}</p>
        </div>
        {saved && <i className={`cr-pill ${saved.enabled ? "ok" : ""}`}>{saved.enabled ? T.on : T.off}</i>}
      </header>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {form && (
        <form className="tq-stack" onSubmit={save} noValidate>
          <label className="cr-check">
            <input
              type="checkbox"
              checked={form.enabled}
              disabled={demo}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            <span>{T.toggle}</span>
          </label>
          <div className="cr-two cr-fit">
            {FIELDS.map((f) => {
              const { min, max } = VACCINE_REMINDER_RANGES[f];
              const bad = parse(f, form[f]) === null;
              return (
                <label key={f} className={`field${bad ? " bad" : ""}`}>
                  <span>{T[f]}</span>
                  <input
                    className="input"
                    inputMode="numeric"
                    disabled={demo}
                    value={form[f]}
                    aria-invalid={bad}
                    onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                  />
                  {bad && <small className="err">{T.invalid(min, max)}</small>}
                </label>
              );
            })}
          </div>
          <p className="cr-sub">{demo ? T.readOnly : T.repeatHint}</p>
          {!demo && (
            <div>
              <button className="btn" disabled={busy || !valid || !changed} aria-busy={busy}>
                {T.save}
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}

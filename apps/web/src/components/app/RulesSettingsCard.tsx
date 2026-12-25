"use client";

import type { ShopRules, ShopRulesInput } from "@petsystem/contracts";
import {
  DEFAULT_SHOP_RULES,
  RESPONSE_HOURS_RANGE,
  SHOP_RULES_RANGES,
  SUGGESTED_BOOKING_RULES,
  overbookCeiling,
} from "@petsystem/contracts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { accountApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import {
  BOOKING_TEXTS,
  RULE_FIELDS,
  RULE_QUESTIONS,
  RULES_TEXTS,
  WEEKDAY_NAMES,
  bookingSummary,
  summaryLines,
  type RuleField,
} from "@/lib/rules-texts";
import { useToast } from "@/lib/toast";

type Form = Record<RuleField, string> & {
  attendant: boolean;
  hours: string;
  days: number[];
  overbook: boolean;
  block: boolean;
};

/** O que a loja ainda não preencheu aparece com a sugestão; só vale depois de salvar. */
const toForm = (r: ShopRules): Form => {
  const untouched = r.attendantCanConfirm == null && r.responseHours == null && r.vanWeekdays == null;
  return {
    daycareSlots: String(r.daycareSlots),
    boardingSlots: String(r.boardingSlots),
    vanSeats: String(r.vanSeats),
    overbookPercent: String(r.overbookPercent),
    attendant: r.attendantCanConfirm ?? SUGGESTED_BOOKING_RULES.attendantCanConfirm,
    hours: String(r.responseHours ?? (untouched ? SUGGESTED_BOOKING_RULES.responseHours : "")),
    days: r.vanWeekdays ?? SUGGESTED_BOOKING_RULES.vanWeekdays,
    overbook: r.overbookOnVagas,
    block: r.blockExpiredVaccine,
  };
};

/** Valor inteiro dentro da faixa, ou null. */
function parseIn(raw: string, { min, max }: { min: number; max: number }): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}
const parse = (field: RuleField, raw: string) => parseIn(raw, SHOP_RULES_RANGES[field]);

/** Só o que difere do que está salvo nas regras de reserva. */
function bookingChanges(saved: ShopRules, form: Form): ShopRulesInput {
  const body: ShopRulesInput = {};
  if (form.attendant !== saved.attendantCanConfirm) body.attendantCanConfirm = form.attendant;
  const hours = form.hours.trim() === "" ? null : parseIn(form.hours, RESPONSE_HOURS_RANGE);
  if (hours !== (saved.responseHours ?? null)) body.responseHours = hours;
  if (saved.vanWeekdays == null || form.days.join() !== saved.vanWeekdays.join()) body.vanWeekdays = form.days;
  if (form.overbook !== saved.overbookOnVagas) body.overbookOnVagas = form.overbook;
  if (form.block !== saved.blockExpiredVaccine) body.blockExpiredVaccine = form.block;
  return body;
}

/** Regras da creche (PET-41 e PET-76): uma pergunta por regra e o resumo antes de salvar. Só dono e gerente. */
export function RulesSettingsCard({
  canEdit,
  creche = false,
  open = true,
  onToggle,
}: {
  canEdit: boolean;
  creche?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const toast = useToast();
  const [saved, setSaved] = useState<ShopRules | null>(null);
  const [form, setForm] = useState<Form>(toForm(DEFAULT_SHOP_RULES));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    accountApi.rules().then(
      (r) => {
        setSaved(r);
        setForm(toForm(r));
      },
      () => setError(RULES_TEXTS.loadError),
    );
  }, []);

  // Quem chega por um link para #regras vê o cartão: só dá para rolar depois que ele tem conteúdo.
  const box = useRef<HTMLElement>(null);
  const shownByLink = useRef(false);
  useEffect(() => {
    if (!open || !saved || shownByLink.current || window.location.hash !== "#regras") return;
    shownByLink.current = true;
    box.current?.scrollIntoView?.({ block: "start" });
  }, [open, saved]);

  const values = {} as Record<RuleField, number | null>;
  for (const f of RULE_FIELDS) values[f] = parse(f, form[f]);
  const badHours = creche && form.hours.trim() !== "" && parseIn(form.hours, RESPONSE_HOURS_RANGE) === null;
  const valid = RULE_FIELDS.every((f) => values[f] !== null) && !badHours;
  const changes: ShopRulesInput = saved && creche && valid ? bookingChanges(saved, form) : {};
  if (saved) {
    for (const f of RULE_FIELDS) {
      const v = values[f];
      if (v !== null && v !== saved[f]) changes[f] = v;
    }
  }
  const dirty = Object.keys(changes).length > 0;
  const suggested = creche && saved !== null && saved.attendantCanConfirm == null && saved.vanWeekdays == null;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!saved || !valid || !dirty) return;
    setBusy(true);
    setError("");
    try {
      const next = await accountApi.updateRules(changes);
      setSaved(next);
      setForm(toForm(next));
      toast(RULES_TEXTS.saved);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const shown = (f: RuleField) => values[f] ?? (saved ? saved[f] : DEFAULT_SHOP_RULES[f]);
  const percent = shown("overbookPercent");
  const title = creche ? RULES_TEXTS.crecheTitle : RULES_TEXTS.title;
  const subtitle = creche ? RULES_TEXTS.crecheSubtitle : RULES_TEXTS.subtitle;
  const locked = !canEdit || !saved;
  const toggleDay = (d: number) =>
    setForm({
      ...form,
      days: form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d].sort(),
    });

  return (
    <section ref={box} className="card panel rise rules-card" id="regras" data-testid="rules-card">
      <header>
        {onToggle ? (
          <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
            <span className="acc-title">
              <h3>{title}</h3>
              <p className="muted small">{subtitle}</p>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        ) : (
          <div>
            <h3>{title}</h3>
            <p className="muted small">{subtitle}</p>
          </div>
        )}
      </header>
      {open && (
        <form className="rules-form" onSubmit={save} noValidate>
          <p className="muted small">{RULES_TEXTS.intro}</p>
          <div className="rules-questions">
            {RULE_FIELDS.map((f) => {
              const q = RULE_QUESTIONS[f];
              const bad = values[f] === null;
              const { min, max } = SHOP_RULES_RANGES[f];
              const isChanged = saved !== null && !bad && values[f] !== saved[f];
              const isDefault = saved !== null && !isChanged && saved[f] === DEFAULT_SHOP_RULES[f];
              return (
                <div key={f} className={`rules-q${isChanged ? " changed" : ""}`}>
                  <h4>{q.question}</h4>
                  {isChanged && saved && <span className="badge warn">{RULES_TEXTS.changedTag(saved[f])}</span>}
                  {isDefault && <span className="badge gray">{RULES_TEXTS.defaultTag}</span>}
                  <label className="field">
                    <span>{q.label}</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      disabled={locked}
                      value={form[f]}
                      aria-invalid={bad}
                      aria-describedby={`rules-${f}-msg`}
                      onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                    />
                  </label>
                  <small id={`rules-${f}-msg`} className={bad ? "error" : "muted"}>
                    {bad ? RULES_TEXTS.invalid(min, max) : (q.hint ?? "")}
                  </small>
                </div>
              );
            })}
            {creche && (
              <>
                <div className="rules-q">
                  <h4>{BOOKING_TEXTS.attendantQuestion}</h4>
                  <label className={`cr-check${form.attendant ? " on" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={form.attendant}
                      onChange={(e) => setForm({ ...form, attendant: e.target.checked })}
                    />
                    <span>{BOOKING_TEXTS.attendantLabel}</span>
                  </label>
                  <small className="muted">{BOOKING_TEXTS.attendantHint}</small>
                </div>
                <div className="rules-q">
                  <h4>{BOOKING_TEXTS.overbookQuestion}</h4>
                  <label className={`cr-check${form.overbook ? " on" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={form.overbook}
                      onChange={(e) => setForm({ ...form, overbook: e.target.checked })}
                    />
                    <span>{BOOKING_TEXTS.overbookLabel}</span>
                  </label>
                  <small className="muted">{BOOKING_TEXTS.overbookHint}</small>
                </div>
                <div className="rules-q">
                  <h4>{BOOKING_TEXTS.blockQuestion}</h4>
                  <label className={`cr-check${form.block ? " on" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={form.block}
                      onChange={(e) => setForm({ ...form, block: e.target.checked })}
                    />
                    <span>{BOOKING_TEXTS.blockLabel}</span>
                  </label>
                  <small className="muted">{BOOKING_TEXTS.blockHint}</small>
                </div>
                <div className="rules-q">
                  <h4>{BOOKING_TEXTS.hoursQuestion}</h4>
                  <label className="field">
                    <span>{BOOKING_TEXTS.hoursLabel}</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      disabled={locked}
                      value={form.hours}
                      aria-invalid={badHours}
                      onChange={(e) => setForm({ ...form, hours: e.target.value })}
                    />
                  </label>
                  <small className={badHours ? "error" : "muted"}>
                    {badHours
                      ? RULES_TEXTS.invalid(RESPONSE_HOURS_RANGE.min, RESPONSE_HOURS_RANGE.max)
                      : BOOKING_TEXTS.hoursHint}
                  </small>
                </div>
                <div className="rules-q">
                  <h4>{BOOKING_TEXTS.daysQuestion}</h4>
                  <div className="chips rules-days" role="group" aria-label={BOOKING_TEXTS.daysQuestion}>
                    {WEEKDAY_NAMES.map((name, d) => (
                      <button
                        key={name}
                        type="button"
                        className="chip"
                        disabled={locked}
                        aria-pressed={form.days.includes(d)}
                        onClick={() => toggleDay(d)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <small className="muted">{BOOKING_TEXTS.daysHint}</small>
                </div>
              </>
            )}
          </div>
          {suggested && <p className="muted small">{BOOKING_TEXTS.suggested}</p>}
          <aside className="rules-summary" aria-label={RULES_TEXTS.summaryTitle}>
            <h4>{RULES_TEXTS.summaryTitle}</h4>
            <ul>
              <li>{summaryLines.daycare(shown("daycareSlots"), overbookCeiling(shown("daycareSlots"), percent))}</li>
              <li>{summaryLines.boarding(shown("boardingSlots"), overbookCeiling(shown("boardingSlots"), percent))}</li>
              <li>{summaryLines.van(shown("vanSeats"))}</li>
              {creche && (
                <>
                  <li>{bookingSummary.attendant(form.attendant)}</li>
                  <li>{bookingSummary.hours(parseIn(form.hours, RESPONSE_HOURS_RANGE))}</li>
                  <li>{bookingSummary.days(form.days)}</li>
                  <li>{bookingSummary.overbook(form.overbook)}</li>
                  <li>{bookingSummary.block(form.block)}</li>
                </>
              )}
            </ul>
          </aside>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {canEdit ? (
            <div className="form-actions">
              <button className="btn" disabled={busy || !valid || !dirty}>
                {busy ? RULES_TEXTS.saving : RULES_TEXTS.save}
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={busy || !saved || (!dirty && valid)}
                onClick={() => saved && (setForm(toForm(saved)), setError(""))}
              >
                {RULES_TEXTS.keep}
              </button>
            </div>
          ) : (
            <p className="muted small">{RULES_TEXTS.readOnly}</p>
          )}
        </form>
      )}
    </section>
  );
}

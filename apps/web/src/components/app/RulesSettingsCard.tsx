"use client";

import type { ShopRules, ShopRulesInput } from "@petsystem/contracts";
import { DEFAULT_SHOP_RULES, SHOP_RULES_RANGES, overbookCeiling } from "@petsystem/contracts";
import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { accountApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { RULE_FIELDS, RULE_QUESTIONS, RULES_TEXTS, summaryLines, type RuleField } from "@/lib/rules-texts";
import { useToast } from "@/lib/toast";

type Form = Record<RuleField, string>;

const toForm = (r: ShopRules): Form => ({
  daycareSlots: String(r.daycareSlots),
  boardingSlots: String(r.boardingSlots),
  vanSeats: String(r.vanSeats),
  overbookPercent: String(r.overbookPercent),
});

/** Valor inteiro dentro da faixa do contrato, ou null. */
function parse(field: RuleField, raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  const { min, max } = SHOP_RULES_RANGES[field];
  return n >= min && n <= max ? n : null;
}

/** Configuração de regras (PET-41): uma pergunta por regra e o resumo antes de salvar. Só dono e gerente. */
export function RulesSettingsCard({
  canEdit,
  open = true,
  onToggle,
}: {
  canEdit: boolean;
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

  const values = {} as Record<RuleField, number | null>;
  for (const f of RULE_FIELDS) values[f] = parse(f, form[f]);
  const valid = RULE_FIELDS.every((f) => values[f] !== null);
  const changed = saved ? RULE_FIELDS.filter((f) => values[f] !== null && values[f] !== saved[f]) : [];

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!saved || !valid || changed.length === 0) return;
    const body: ShopRulesInput = {};
    for (const f of changed) body[f] = values[f] as number;
    setBusy(true);
    setError("");
    try {
      const next = await accountApi.updateRules(body);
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

  return (
    <section className="card panel rise rules-card" id="regras" data-testid="rules-card">
      <header>
        {onToggle ? (
          <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
            <span className="acc-title">
              <h3>{RULES_TEXTS.title}</h3>
              <p className="muted small">{RULES_TEXTS.subtitle}</p>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        ) : (
          <div>
            <h3>{RULES_TEXTS.title}</h3>
            <p className="muted small">{RULES_TEXTS.subtitle}</p>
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
                      disabled={!canEdit || !saved}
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
          </div>
          <aside className="rules-summary" aria-label={RULES_TEXTS.summaryTitle}>
            <h4>{RULES_TEXTS.summaryTitle}</h4>
            <ul>
              <li>{summaryLines.daycare(shown("daycareSlots"), overbookCeiling(shown("daycareSlots"), percent))}</li>
              <li>{summaryLines.boarding(shown("boardingSlots"), overbookCeiling(shown("boardingSlots"), percent))}</li>
              <li>{summaryLines.van(shown("vanSeats"))}</li>
            </ul>
          </aside>
          {error && <p className="error" role="alert">{error}</p>}
          {canEdit ? (
            <div className="form-actions">
              <button className="btn" disabled={busy || !valid || changed.length === 0}>{busy ? RULES_TEXTS.saving : RULES_TEXTS.save}</button>
              <button
                type="button"
                className="btn ghost"
                disabled={busy || !saved || (changed.length === 0 && valid)}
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

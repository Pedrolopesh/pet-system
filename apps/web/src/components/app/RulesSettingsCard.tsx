"use client";

import type { ShopRules, ShopRulesInput } from "@petsystem/contracts";
import {
  DEFAULT_SHOP_RULES,
  RESPONSE_HOURS_RANGE,
  SHOP_RULES_RANGES,
  SUGGESTED_BOOKING_RULES,
  overbookCeiling,
} from "@petsystem/contracts";
import { TURMAS, TURMA_LABEL, type TurmaId } from "@petsystem/contracts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CalendarItem, Member } from "@petsystem/contracts";
import { LABELS } from "@petsystem/contracts";
import Link from "next/link";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { accountApi, calendarApi } from "@/lib/api";
import { useServicos } from "@/lib/servicos";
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
  /** Dias da semana fechados para creche (0 = domingo). */
  closedDays: number[];
  overbook: boolean;
  block: boolean;
  /** Turmas (PET-120): faixas e lotação de cada turma (vazio = sem número, não bloqueia). */
  puppy: string;
  small: string;
  medium: string;
  lots: Record<TurmaId, string>;
};

const LOT_FIELD: Record<TurmaId, "turmaSlotsFilhotes" | "turmaSlotsPequenos" | "turmaSlotsMedios" | "turmaSlotsGrandes"> = {
  filhotes: "turmaSlotsFilhotes",
  pequenos: "turmaSlotsPequenos",
  medios: "turmaSlotsMedios",
  grandes: "turmaSlotsGrandes",
};
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "2026-12-25" vira "25 de dezembro". */
const longDay = (iso: string) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;
const lotText =(n: number | null) => (n === null ? "" : String(n));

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
    closedDays: r.closedWeekdays ?? [0],
    overbook: r.overbookOnVagas,
    block: r.blockExpiredVaccine,
    puppy: String(r.puppyMaxMonths),
    small: String(r.smallMaxKg),
    medium: String(r.mediumMaxKg),
    lots: {
      filhotes: lotText(r.turmaSlotsFilhotes),
      pequenos: lotText(r.turmaSlotsPequenos),
      medios: lotText(r.turmaSlotsMedios),
      grandes: lotText(r.turmaSlotsGrandes),
    },
  };
};

/** Turmas: faixas inteiras e lotação (vazio = sem número). `null` em `bands` quando algum campo está inválido. */
function turmaState(form: Form) {
  const puppy = parseIn(form.puppy, { min: 1, max: 36 });
  const small = parseIn(form.small, { min: 1, max: 100 });
  const medium = parseIn(form.medium, { min: 2, max: 150 });
  const lots = {} as Record<TurmaId, number | null | "bad">;
  for (const t of TURMAS) {
    const raw = form.lots[t].trim();
    lots[t] = raw === "" ? null : (parseIn(raw, { min: 0, max: 500 }) ?? "bad");
  }
  const orderBad = small !== null && medium !== null && small >= medium;
  const valid = puppy !== null && small !== null && medium !== null && !orderBad && TURMAS.every((t) => lots[t] !== "bad");
  return { puppy, small, medium, lots, orderBad, valid };
}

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
  if (saved.closedWeekdays && form.closedDays.join() !== [...saved.closedWeekdays].sort().join())
    body.closedWeekdays = form.closedDays;
  if (form.overbook !== saved.overbookOnVagas) body.overbookOnVagas = form.overbook;
  if (form.block !== saved.blockExpiredVaccine) body.blockExpiredVaccine = form.block;
  const t = turmaState(form);
  if (t.valid) {
    if (t.puppy !== saved.puppyMaxMonths) body.puppyMaxMonths = t.puppy!;
    if (t.small !== saved.smallMaxKg) body.smallMaxKg = t.small!;
    if (t.medium !== saved.mediumMaxKg) body.mediumMaxKg = t.medium!;
    for (const id of TURMAS) {
      const v = t.lots[id] as number | null;
      if (v !== saved[LOT_FIELD[id]]) body[LOT_FIELD[id]] = v;
    }
  }
  return body;
}

/** Regras da creche (PET-41 e PET-76): uma pergunta por regra e o resumo antes de salvar. Só dono e gerente. */
export function RulesSettingsCard({
  canEdit,
  creche = false,
  tela = false,
  open = true,
  onToggle,
}: {
  canEdit: boolean;
  creche?: boolean;
  /** Tela própria "Regras da creche" (ESTILO-A2 · 08), em vez do cartão de Configurações. */
  tela?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const toast = useToast();
  const [saved, setSaved] = useState<ShopRules | null>(null);
  const [form, setForm] = useState<Form>(toForm(DEFAULT_SHOP_RULES));
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const servicos = useServicos();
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

  // Só a tela própria mostra quem confirma e os dias fechados; leitura, sem mudar nada.
  const [extras, setExtras] = useState<{ members: Member[]; closed: CalendarItem[]; today: string }>({
    members: [],
    closed: [],
    today: "",
  });
  useEffect(() => {
    if (!tela) return;
    // Dia de hoje no horário de Brasília (em UTC, à noite o dia já seria o de amanhã).
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    Promise.all([accountApi.get().catch(() => null), calendarApi.list().catch(() => [] as CalendarItem[])]).then(([a, closed]) =>
      setExtras({ members: a?.members ?? [], closed, today }),
    );
  }, [tela]);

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
  const turmas = turmaState(form);
  const valid = RULE_FIELDS.every((f) => values[f] !== null) && !badHours && (!creche || turmas.valid);
  const changes: ShopRulesInput = saved && creche && valid ? bookingChanges(saved, form) : {};
  if (saved) {
    for (const f of RULE_FIELDS) {
      const v = values[f];
      if (v !== null && v !== saved[f]) changes[f] = v;
    }
  }
  const dirty = Object.keys(changes).length > 0;
  const suggested = creche && saved !== null && saved.attendantCanConfirm == null && saved.vanWeekdays == null;

  /** PET-198: o envio só abre o resumo; grava depois de confirmar. */
  function save(e: FormEvent) {
    e.preventDefault();
    if (!saved || !valid || !dirty) return;
    setError("");
    setConfirmando(true);
  }

  async function gravar() {
    setConfirmando(false);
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
  const toggleClosedDay = (d: number) =>
    setForm({
      ...form,
      closedDays: form.closedDays.includes(d)
        ? form.closedDays.filter((x) => x !== d)
        : [...form.closedDays, d].sort(),
    });

  const itensDoResumo = (
    <>
      {servicos.creche && <li>{summaryLines.daycare(shown("daycareSlots"), overbookCeiling(shown("daycareSlots"), percent))}</li>}
      {servicos.hotel && <li>{summaryLines.boarding(shown("boardingSlots"), overbookCeiling(shown("boardingSlots"), percent))}</li>}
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
    </>
  );
  const confirmacao = (
    <Modal
      open={confirmando}
      title="Confirmar as regras"
      onClose={() => setConfirmando(false)}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={() => setConfirmando(false)}>Voltar</button>
          <button type="button" className="btn" onClick={() => void gravar()}>Confirmar e salvar</button>
        </>
      }
    >
      <p className="muted">Confira antes de salvar:</p>
      <ul>{itensDoResumo}</ul>
    </Modal>
  );

  if (tela) {
    const numero = (f: RuleField, label: string) => {
      const bad = values[f] === null;
      const { min, max } = SHOP_RULES_RANGES[f];
      return (
        <label className="field" key={f}>
          <span>{label}</span>
          <input
            className="input"
            inputMode="numeric"
            disabled={locked}
            value={form[f]}
            aria-invalid={bad}
            onChange={(e) => setForm({ ...form, [f]: e.target.value })}
          />
          {bad && <small className="error">{RULES_TEXTS.invalid(min, max)}</small>}
        </label>
      );
    };
    const check = (on: boolean, label: string, hint: string, set: (v: boolean) => void) => (
      <div className="reg-check">
        <label className={`cr-check${on ? " on" : ""}`}>
          <input type="checkbox" disabled={locked} checked={on} onChange={(e) => set(e.target.checked)} />
          <span>{label}</span>
        </label>
        <small className="muted">{hint}</small>
      </div>
    );
    const quemConfirma = [
      ...extras.members.filter((m) => m.role !== "atendente"),
      ...(form.attendant ? extras.members.filter((m) => m.role === "atendente") : []),
    ];
    const fechados = extras.closed.filter((c) => c.kind === "sem_creche" && (c.endDay ?? c.startDay) >= extras.today);
    const salvar = (
      <button className="btn lg reg-salvar" disabled={busy || !valid || !dirty}>
        {busy ? RULES_TEXTS.saving : RULES_TEXTS.save}
      </button>
    );
    return (
      <div className="cr reg" data-testid="rules-card">
        <PageHeader title={RULES_TEXTS.crecheTitle} subtitle="Vagas, encaixe, quem confirma pedidos e prazo para responder.">
          {canEdit && (
            <button type="submit" form="reg-form" className="btn ghost" disabled={busy || !valid || !dirty}>
              <Icon name="check" size={18} /> {RULES_TEXTS.save}
            </button>
          )}
        </PageHeader>
        <form id="reg-form" className="reg-grid" onSubmit={save} noValidate>
          <div className="costura" aria-hidden="true" />
          <section className="reg-col" aria-labelledby="reg-limites">
            <h3 className="tit" id="reg-limites">
              Limites de todo o dia <span>Os mesmos da tela de vagas por dia.</span>
            </h3>
            <div className="corpo">
              {servicos.creche && numero("daycareSlots", "Vagas de creche")}
              {servicos.hotel && numero("boardingSlots", "Vagas de hotel")}
              {numero("vanSeats", "Lugares na van")}
              <h4 className="reg-sub">Encaixe acima do limite</h4>
              <p className="reg-dica">Acima do limite, o encaixe só vale com a confirmação do dono ou gerente.</p>
              {numero("overbookPercent", "Encaixe até (%)")}
              <small className="muted">{RULE_QUESTIONS.overbookPercent.hint}</small>
              {check(form.overbook, BOOKING_TEXTS.overbookLabel, BOOKING_TEXTS.overbookHint, (v) => setForm({ ...form, overbook: v }))}
              {check(form.block, BOOKING_TEXTS.blockLabel, BOOKING_TEXTS.blockHint, (v) => setForm({ ...form, block: v }))}
              <h4 className="reg-sub">Turmas</h4>
              <p className="reg-dica">Faixas de idade e peso e quantos pets cabem em cada turma.</p>
              <label className="field">
                <span>Filhote até (meses)</span>
                <input className="input" inputMode="numeric" disabled={locked} value={form.puppy} aria-invalid={turmas.puppy === null}
                  onChange={(e) => setForm({ ...form, puppy: e.target.value })} />
              </label>
              <label className="field">
                <span>Pequeno até (kg)</span>
                <input className="input" inputMode="numeric" disabled={locked} value={form.small} aria-invalid={turmas.small === null || turmas.orderBad}
                  onChange={(e) => setForm({ ...form, small: e.target.value })} />
              </label>
              <label className="field">
                <span>Médio até (kg)</span>
                <input className="input" inputMode="numeric" disabled={locked} value={form.medium} aria-invalid={turmas.medium === null || turmas.orderBad}
                  onChange={(e) => setForm({ ...form, medium: e.target.value })} />
              </label>
              <small className={!turmas.valid ? "error" : "muted"}>
                {turmas.orderBad
                  ? "O limite do médio precisa ser maior que o do pequeno."
                  : !turmas.valid
                    ? "Use números inteiros: meses de 1 a 36 e quilos de 1 a 150."
                    : "Acima do limite do médio, o pet vai para os Grandes. Pet sem peso e sem idade fica sem turma."}
              </small>
              {TURMAS.map((t) => (
                <label key={t} className="field">
                  <span>Lotação {TURMA_LABEL[t]}</span>
                  <input className="input" inputMode="numeric" disabled={locked} value={form.lots[t]} aria-invalid={turmas.lots[t] === "bad"}
                    onChange={(e) => setForm({ ...form, lots: { ...form.lots, [t]: e.target.value } })} />
                </label>
              ))}
              <small className={TURMAS.some((t) => turmas.lots[t] === "bad") ? "error" : "muted"}>
                {TURMAS.some((t) => turmas.lots[t] === "bad")
                  ? "Use um número inteiro de 0 a 500 ou deixe vazio."
                  : "Vazio = sem número definido: a turma só conta os pets e não bloqueia nada."}
              </small>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              {canEdit ? salvar : <p className="muted small">{RULES_TEXTS.readOnly}</p>}
            </div>
          </section>
          <section className="reg-col" aria-labelledby="reg-prazo">
            <h3 className="tit" id="reg-prazo">
              Prazo para responder <span>Quanto tempo a equipe tem para confirmar um pedido.</span>
            </h3>
            <div className="corpo">
              <label className="field">
                <span>Prazo de resposta (horas)</span>
                <input className="input" inputMode="numeric" disabled={locked} value={form.hours} aria-invalid={badHours}
                  onChange={(e) => setForm({ ...form, hours: e.target.value })} />
              </label>
              <small className={badHours ? "error" : "muted"}>
                {badHours ? RULES_TEXTS.invalid(RESPONSE_HOURS_RANGE.min, RESPONSE_HOURS_RANGE.max) : BOOKING_TEXTS.hoursHint}
              </small>
              <h4 className="reg-sub">Quem confirma pedidos</h4>
              <ul className="reg-lista">
                {quemConfirma.map((m) => (
                  <li key={m.id}>
                    <strong>{m.name}</strong>
                    <span>{LABELS.userRole[m.role]}</span>
                  </li>
                ))}
              </ul>
              {check(form.attendant, BOOKING_TEXTS.attendantLabel, BOOKING_TEXTS.attendantHint, (v) => setForm({ ...form, attendant: v }))}
              <h4 className="reg-sub">Dias com van</h4>
              <div className="chips rules-days" role="group" aria-label={BOOKING_TEXTS.daysQuestion}>
                {WEEKDAY_NAMES.map((name, d) => (
                  <button key={name} type="button" className="chip" disabled={locked} aria-pressed={form.days.includes(d)} onClick={() => toggleDay(d)}>
                    {name}
                  </button>
                ))}
              </div>
              <small className="muted">{BOOKING_TEXTS.daysHint}</small>
              <h4 className="reg-sub">{BOOKING_TEXTS.closedQuestion}</h4>
              <div className="chips rules-days" role="group" aria-label={BOOKING_TEXTS.closedQuestion}>
                {WEEKDAY_NAMES.map((name, d) => (
                  <button key={name} type="button" className="chip" disabled={locked} aria-pressed={form.closedDays.includes(d)} onClick={() => toggleClosedDay(d)}>
                    {name}
                  </button>
                ))}
              </div>
              <small className="muted">{BOOKING_TEXTS.closedHint}</small>
              <h4 className="reg-sub">Dias fechados</h4>
              <ul className="reg-lista">
                {fechados.length === 0 && <li className="reg-vazio">Nenhum dia fechado por enquanto.</li>}
                {fechados.map((c) => (
                  <li key={c.id}>
                    <strong>
                      <Icon name="alert" size={18} /> {longDay(c.startDay)}
                      {c.endDay ? ` a ${longDay(c.endDay)}` : ""}
                    </strong>
                    <span>{c.description || (c.title === "Dia sem creche" ? "" : c.title)}</span>
                  </li>
                ))}
              </ul>
              <Link className="btn ghost reg-fechar" href="/app/calendario/">
                <Icon name="plus" size={18} /> Fechar um dia
              </Link>
              {suggested && <p className="muted small">{BOOKING_TEXTS.suggested}</p>}
            </div>
          </section>
        </form>
        {confirmacao}
      </div>
    );
  }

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
                <div className="rules-q" data-testid="rules-turmas">
                  <h4>Como a creche separa as turmas?</h4>
                  <label className="field">
                    <span>Filhote até (meses)</span>
                    <input className="input" inputMode="numeric" disabled={locked} value={form.puppy} aria-invalid={turmas.puppy === null}
                      onChange={(e) => setForm({ ...form, puppy: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Pequeno até (kg)</span>
                    <input className="input" inputMode="numeric" disabled={locked} value={form.small} aria-invalid={turmas.small === null || turmas.orderBad}
                      onChange={(e) => setForm({ ...form, small: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Médio até (kg)</span>
                    <input className="input" inputMode="numeric" disabled={locked} value={form.medium} aria-invalid={turmas.medium === null || turmas.orderBad}
                      onChange={(e) => setForm({ ...form, medium: e.target.value })} />
                  </label>
                  <small className={!turmas.valid ? "error" : "muted"}>
                    {turmas.orderBad
                      ? "O limite do médio precisa ser maior que o do pequeno."
                      : !turmas.valid
                        ? "Use números inteiros: meses de 1 a 36 e quilos de 1 a 150."
                        : "Acima do limite do médio, o pet vai para os Grandes. Pet sem peso e sem idade fica sem turma."}
                  </small>
                </div>
                <div className="rules-q" data-testid="rules-lotacao">
                  <h4>Quantos pets cabem em cada turma?</h4>
                  {TURMAS.map((t) => (
                    <label key={t} className="field">
                      <span>Lotação {TURMA_LABEL[t]}</span>
                      <input className="input" inputMode="numeric" disabled={locked} value={form.lots[t]} aria-invalid={turmas.lots[t] === "bad"}
                        onChange={(e) => setForm({ ...form, lots: { ...form.lots, [t]: e.target.value } })} />
                    </label>
                  ))}
                  <small className={TURMAS.some((t) => turmas.lots[t] === "bad") ? "error" : "muted"}>
                    {TURMAS.some((t) => turmas.lots[t] === "bad")
                      ? "Use um número inteiro de 0 a 500 ou deixe vazio."
                      : "Vazio = sem número definido: a turma só conta os pets e não bloqueia nada."}
                  </small>
                </div>
                <div className="rules-q">
                  <h4>{BOOKING_TEXTS.closedQuestion}</h4>
                  <div className="chips rules-days" role="group" aria-label={BOOKING_TEXTS.closedQuestion}>
                    {WEEKDAY_NAMES.map((name, d) => (
                      <button
                        key={name}
                        type="button"
                        className="chip"
                        disabled={locked}
                        aria-pressed={form.closedDays.includes(d)}
                        onClick={() => toggleClosedDay(d)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <small className="muted">{BOOKING_TEXTS.closedHint}</small>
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
              {itensDoResumo}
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
      {confirmacao}
    </section>
  );
}

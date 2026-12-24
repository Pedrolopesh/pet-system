"use client";

import type { EntryPrep, ExitPrep, Hoje, HojePet, HojeSearchHit } from "@petsystem/contracts";
import { needsSingle, weekPlanText } from "@petsystem/contracts";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Avatar, Skeletons } from "@/components/ui";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const LONG = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const SHOW = 6;

function VaccineTag({ pet }: { pet: HojePet }) {
  const s = pet.vaccine;
  const tone =
    s.state === "vencida"
      ? "danger"
      : s.state === "vence_em_breve"
        ? "warn"
        : s.state === "sem_registro"
          ? "muted"
          : "ok";
  return <i className={`cr-pill ${tone}`}>{s.label}</i>;
}

function PetRow({
  pet,
  action,
  onAction,
  present,
}: {
  pet: HojePet;
  action: string;
  onAction: () => void;
  present?: boolean;
}) {
  return (
    <li className="cr-pet">
      {!present && <span className="cr-time">{pet.time}</span>}
      <Avatar name={pet.petName} size={38} />
      <div className="cr-pet-id">
        <strong>{pet.petName}</strong>
        <small>
          {present
            ? `${pet.breed || "Sem raça"} · chegou ${pet.time}`
            : `${[pet.breed || "Sem raça", pet.ageText].filter(Boolean).join(", ")} · ${pet.tutorName}`}
        </small>
      </div>
      {!present && (
        <>
          <VaccineTag pet={pet} />
          <span className="cr-balance">{pet.balance}</span>
        </>
      )}
      <button type="button" className={present ? "btn ghost" : "btn"} onClick={onAction}>
        {action}
      </button>
    </li>
  );
}

export function HojeCreche() {
  const toast = useToast();
  const [data, setData] = useState<Hoje | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<HojeSearchHit[] | null>(null);
  const [entry, setEntry] = useState<string | null>(useSearchParams().get("entrada"));
  const [exit, setExit] = useState<string | null>(null);
  const [allArr, setAllArr] = useState(false);
  const [allIn, setAllIn] = useState(false);

  const load = useCallback(() => crecheApi.hoje().then(setData, (e) => setError(friendly(e))), []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const t = setTimeout(() => crecheApi.busca(q).then(setHits, () => setHits([])), 250);
    return () => clearTimeout(t);
  }, [query]);
  const shownHits = query.trim().length < 2 ? null : hits;

  const done = (msg: string) => {
    toast(msg, "ok");
    setEntry(null);
    setExit(null);
    setQuery("");
    void load();
  };

  const arrivals = data ? (allArr ? data.arrivals : data.arrivals.slice(0, SHOW)) : [];
  const present = data ? (allIn ? data.present : data.present.slice(0, SHOW)) : [];

  return (
    <div className="cr">
      <PageHeader
        title="Hoje na creche"
        subtitle={
          data ? `${cap(LONG.format(new Date(`${data.today}T12:00:00Z`)))} · Agora ${hhmm(data.now)}` : undefined
        }
      >
        <div className="cr-search">
          <input
            className="input"
            type="search"
            placeholder="Buscar pet ou tutor"
            aria-label="Buscar pet ou tutor"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {shownHits && (
            <ul className="cr-hits" role="listbox">
              {shownHits.length === 0 && <li className="cr-hit-empty">Nenhum pet encontrado para “{query.trim()}”.</li>}
              {shownHits.map((h) => (
                <li key={h.petId}>
                  <button
                    type="button"
                    onClick={() =>
                      h.state === "na_creche" && h.appointmentId ? setExit(h.appointmentId) : setEntry(h.petId)
                    }
                  >
                    <strong>{h.petName}</strong>
                    <small>{[h.breed, h.tutorName].filter(Boolean).join(" · ")}</small>
                    <i
                      className={`cr-pill ${h.state === "na_creche" ? "ok" : h.state === "esperado" ? "warn" : "muted"}`}
                    >
                      {
                        {
                          esperado: "Esperado hoje",
                          na_creche: "Na creche",
                          saiu: "Já saiu",
                          sem_reserva: "Sem reserva",
                        }[h.state]
                      }
                    </i>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => document.querySelector<HTMLInputElement>(".cr-search input")?.focus()}
        >
          Registrar entrada
        </button>
      </PageHeader>

      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <Skeletons count={3} height={120} />}
      {data && (
        <>
          <section className="cr-kpis" aria-label="Resumo de hoje">
            <article className="cr-kpi">
              <p>Na creche agora</p>
              <strong>{data.inside}</strong>
              <small>{data.firstArrival ? `Primeira chegada às ${data.firstArrival}` : "Ninguém chegou ainda"}</small>
            </article>
            <article className="cr-kpi">
              <p>Ainda vão chegar</p>
              <strong>{data.expected}</strong>
              <small>
                {data.nextExpected
                  ? `Próxima: ${data.nextExpected.petName}, ${data.nextExpected.time}`
                  : "Todos os esperados chegaram"}
              </small>
            </article>
            <article className="cr-kpi">
              <p>Vagas livres hoje</p>
              <strong>{data.slots.limit === null ? "—" : Math.max(0, data.slots.limit - data.slots.used)}</strong>
              <small>
                {data.slots.limit === null
                  ? "Sem limite cadastrado"
                  : `${data.slots.used} de ${data.slots.limit} vagas ocupadas`}
              </small>
            </article>
            <article className="cr-kpi">
              <p>Vacina com problema</p>
              <strong className={data.vaccineProblems.total ? "danger" : "ok"}>{data.vaccineProblems.total}</strong>
              <small>
                {data.vaccineProblems.total === 0
                  ? "Nenhuma pendência"
                  : [
                      data.vaccineProblems.expired
                        ? `${data.vaccineProblems.expired} vencida${data.vaccineProblems.expired > 1 ? "s" : ""}`
                        : "",
                      data.vaccineProblems.soon
                        ? `${data.vaccineProblems.soon} vence${data.vaccineProblems.soon > 1 ? "m" : ""} esta semana`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(", ")}
              </small>
            </article>
          </section>

          {data.alert && (
            <div className="cr-alert danger" role="alert">
              <div>
                <strong>{data.alert.title}</strong>
                <p>{data.alert.text}</p>
              </div>
              <button type="button" className="btn ghost" onClick={() => setEntry(data.alert!.petId)}>
                Ver vacina
              </button>
            </div>
          )}

          <div className="cr-cols even">
            <section className="cr-card" aria-labelledby="cr-arr">
              <header>
                <h3 id="cr-arr">
                  Chegam hoje <i className="cr-count">{data.arrivals.length} esperados</i>
                </h3>
                <span className="cr-head-hint">Saldo agora</span>
              </header>
              {data.arrivals.length === 0 ? (
                <div className="cr-empty-box">
                  <strong>Todos os esperados de hoje já chegaram</strong>
                  <p>Visitas extras entram pelo botão Registrar entrada.</p>
                </div>
              ) : (
                <ul className="cr-list">
                  {arrivals.map((p) => (
                    <PetRow key={p.appointmentId} pet={p} action="Entrada" onAction={() => setEntry(p.petId)} />
                  ))}
                </ul>
              )}
              {data.arrivals.length > SHOW && (
                <button type="button" className="cr-more" onClick={() => setAllArr((v) => !v)}>
                  {allArr ? "Ver menos" : `Ver os outros ${data.arrivals.length - SHOW}`}
                </button>
              )}
            </section>

            <section className="cr-card" aria-labelledby="cr-in">
              <header>
                <h3 id="cr-in">
                  Na creche agora <i className="cr-count ok">{data.inside} pets</i>
                </h3>
              </header>
              {data.present.length === 0 ? (
                <div className="cr-empty-box">
                  <strong>Ninguém na creche no momento</strong>
                  <p>Quem der entrada aparece aqui para a saída.</p>
                </div>
              ) : (
                <ul className="cr-list">
                  {present.map((p) => (
                    <PetRow
                      key={p.appointmentId}
                      pet={p}
                      present
                      action="Saída"
                      onAction={() => setExit(p.appointmentId)}
                    />
                  ))}
                </ul>
              )}
              {data.present.length > SHOW && (
                <button type="button" className="cr-more" onClick={() => setAllIn((v) => !v)}>
                  {allIn ? "Ver menos" : `Ver os outros ${data.present.length - SHOW}`}
                </button>
              )}
            </section>
          </div>
        </>
      )}

      <EntryDrawer petId={entry} onClose={() => setEntry(null)} onDone={done} />
      <ExitDrawer appointmentId={exit} onClose={() => setExit(null)} onDone={done} />
    </div>
  );
}

/* ---------- Registrar entrada ---------- */

type Bringer = { kind: "tutor" | "autorizado" | "outro"; name: string };

function EntryDrawer({
  petId,
  onClose,
  onDone,
}: {
  petId: string | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const toast = useToast();
  const [loaded, setPrep] = useState<EntryPrep | null>(null);
  const prep = loaded && loaded.petId === petId ? loaded : null;
  const [bringer, setBringer] = useState<Bringer>({ kind: "tutor", name: "" });
  const [other, setOther] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [action, setAction] = useState<"conferida" | "entrar" | "nao_receber">("conferida");
  const [reason, setReason] = useState("");
  const [billing, setBilling] = useState<"pacote" | "avulsa">("pacote");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!petId) return;
    crecheApi.entryPrep(petId).then(
      (p) => {
        setPrep(p);
        setBringer({ kind: "tutor", name: p.bringers[0]?.name ?? "" });
        setOther("");
        setTime(p.suggestedTime);
        setNote("");
        setAction("conferida");
        setReason("");
        setBilling(p.balance ? "pacote" : "avulsa");
      },
      (e) => toast(friendly(e), "error"),
    );
  }, [petId, toast]);

  const expired = prep?.vaccine.state === "vencida";
  const soon = prep?.vaccine.state === "vence_em_breve";
  const who = bringer.kind === "outro" ? other.trim() : bringer.name;
  const needReason = expired && action === "entrar" && !reason.trim();
  const noSlot = !!prep && !prep.reserved && prep.slots.limit !== null && prep.slots.used >= prep.slots.limit;
  const canSubmit = !!prep && !!who && !needReason && !(noSlot && !(expired && action === "nao_receber"));

  async function submit() {
    if (!prep || busy) return;
    setBusy(true);
    try {
      const res = await crecheApi.entry({
        petId: prep.petId,
        appointmentId: prep.appointmentId,
        bringer: { kind: bringer.kind, name: who },
        time,
        note,
        vaccine: expired ? { action, reason: action === "conferida" ? "" : reason } : null,
        billing,
      });
      onDone(
        res.received
          ? `Entrada de ${prep.pet.name} registrada.`
          : `${prep.pet.name} não foi recebido hoje; a vaga foi liberada.`,
      );
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const available = prep?.balance?.available ?? null;
  const after = available !== null && billing === "pacote" ? available - 1 : null;
  const label = expired
    ? action === "nao_receber"
      ? `Não receber ${prep?.pet.name ?? ""} hoje`
      : "Registrar entrada com aviso"
    : `Confirmar entrada ${prep ? `d${/a$/i.test(prep.pet.name) ? "a" : "o"} ${prep.pet.name}` : ""}`;

  return (
    <Drawer
      open={!!petId}
      title="Registrar entrada"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={!canSubmit} onClick={submit}>
            {label}
          </ActionButton>
        </>
      }
    >
      {!prep ? (
        <Skeletons count={3} height={80} />
      ) : (
        <>
          <div className="cr-pet-head">
            <Avatar name={prep.pet.name} size={52} />
            <div>
              <h3>{prep.pet.name}</h3>
              <p>{prep.pet.breed || "Sem raça informada"}</p>
              <p>
                Tutor: {prep.pet.tutorName}
                {prep.pet.tutorPhone ? ` · ${prep.pet.tutorPhone}` : ""}
              </p>
            </div>
          </div>

          {expired && (
            <div className="cr-alert danger">
              <div>
                <strong>
                  {prep.vaccine.vaccine} vencida desde {prep.vaccine.dueDay?.slice(8, 10)}/
                  {prep.vaccine.dueDay?.slice(5, 7)} (há {-(prep.vaccine.days ?? 0)} dias)
                </strong>
                <p>A creche pede a carteira em dia. Escolha o que fazer antes de registrar a entrada.</p>
              </div>
            </div>
          )}
          {soon && (
            <div className="cr-alert warn">
              <div>
                <strong>{prep.vaccine.label}</strong>
                <p>Pode entrar hoje. Lembre o tutor de levar o pet ao veterinário.</p>
              </div>
            </div>
          )}
          {!prep.reserved && (
            <>
              <div className="cr-alert warn">
                <div>
                  <strong>{prep.pet.name} não tem reserva hoje</strong>
                  <p>Ele pode entrar se houver vaga livre no dia.</p>
                </div>
              </div>
              {noSlot ? (
                <div className="cr-alert danger">
                  <div>
                    <strong>Dia lotado</strong>
                    <p>Não há vaga livre hoje. A entrada fica bloqueada até liberar uma vaga.</p>
                  </div>
                </div>
              ) : (
                <div className="cr-alert ok">
                  <div>
                    <strong>
                      Tem vaga{prep.slots.limit !== null ? `: ${prep.slots.limit - prep.slots.used} livres hoje` : ""}
                    </strong>
                    <p>Com {prep.pet.name}, o dia fica com mais uma vaga ocupada.</p>
                  </div>
                </div>
              )}
            </>
          )}

          {expired && (
            <fieldset className="cr-choices">
              <legend>O que aconteceu</legend>
              {(
                [
                  ["conferida", "Carteira conferida", "O tutor mostrou a vacina nova. Você atualiza a data e segue."],
                  ["entrar", "Entrar mesmo assim", "O motivo fica anotado na visita e na ficha do pet."],
                  ["nao_receber", "Não receber hoje", "A vaga é liberada e o pacote não baixa."],
                ] as const
              ).map(([v, t, d]) => (
                <label key={v} className={action === v ? "on" : ""}>
                  <input type="radio" name="vac" checked={action === v} onChange={() => setAction(v)} />
                  <span>
                    <strong>{t}</strong>
                    <small>{d}</small>
                  </span>
                </label>
              ))}
              {action !== "conferida" && (
                <label className="field">
                  <span>Motivo{action === "entrar" ? " (obrigatório)" : ""}</span>
                  <input
                    className="input"
                    value={reason}
                    maxLength={200}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ex.: vacina marcada para 17/12, mostrou o agendamento"
                  />
                </label>
              )}
            </fieldset>
          )}

          {prep.plan && (
            <div className={`cr-alert${needsSingle(prep.plan) ? " warn" : ""}`} role="status">
              <div>
                <strong>Mensal: {weekPlanText(prep.plan)}</strong>
                {needsSingle(prep.plan) && <p>A visita de hoje só entra como diária avulsa; o plano não é usado.</p>}
              </div>
            </div>
          )}

          {!prep.reserved || prep.balance ? (
            <fieldset className="cr-choices">
              <legend>Como conta esta visita</legend>
              {prep.balance && (
                <label className={billing === "pacote" ? "on" : ""}>
                  <input
                    type="radio"
                    name="bill"
                    checked={billing === "pacote"}
                    onChange={() => setBilling("pacote")}
                  />
                  <span>
                    <strong>Usar o pacote</strong>
                    <small>
                      {prep.balance.available === null
                        ? (prep.balance.purchaseLabel ?? "Mensal")
                        : `${prep.balance.purchaseLabel ?? "Pacote"} · saldo ${prep.balance.available}`}
                    </small>
                  </span>
                </label>
              )}
              <label className={billing === "avulsa" ? "on" : ""}>
                <input type="radio" name="bill" checked={billing === "avulsa"} onChange={() => setBilling("avulsa")} />
                <span>
                  <strong>Diária avulsa</strong>
                  <small>Anotada para cobrar depois</small>
                </span>
              </label>
            </fieldset>
          ) : null}

          <fieldset className="cr-choices">
            <legend>Quem trouxe</legend>
            {prep.bringers.map((b) => (
              <label key={b.name} className={bringer.kind !== "outro" && bringer.name === b.name ? "on" : ""}>
                <input
                  type="radio"
                  name="who"
                  checked={bringer.kind !== "outro" && bringer.name === b.name}
                  onChange={() => setBringer({ kind: b.kind, name: b.name })}
                />
                <span>
                  <strong>{b.name}</strong>
                  <small>{b.label}</small>
                </span>
              </label>
            ))}
            <label className={bringer.kind === "outro" ? "on" : ""}>
              <input
                type="radio"
                name="who"
                checked={bringer.kind === "outro"}
                onChange={() => setBringer({ kind: "outro", name: "" })}
              />
              <span>
                <strong>Outra pessoa</strong>
                <small>Anote o nome e o documento</small>
              </span>
            </label>
            {bringer.kind === "outro" && (
              <input
                className="input"
                value={other}
                maxLength={80}
                onChange={(e) => setOther(e.target.value)}
                placeholder="Nome e documento de quem trouxe"
                aria-label="Nome de quem trouxe"
              />
            )}
          </fieldset>

          <div className="cr-two">
            <label className="field">
              <span>Horário de chegada</span>
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              <small>Preenchido com a hora de agora</small>
            </label>
            <label className="field">
              <span>Observação (opcional)</span>
              <input
                className="input"
                value={note}
                maxLength={200}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: comeu às 7h, coleira azul"
              />
            </label>
          </div>

          {(after !== null || !prep.reserved) && !(expired && action === "nao_receber") && (
            <div className="cr-confirm">
              <p>Ao confirmar</p>
              {after !== null && prep.balance && (
                <div>
                  <span>{prep.balance.purchaseLabel ?? "Pacote"}</span>
                  <span>
                    {prep.balance.available} →{" "}
                    <b>
                      {after} {after === 1 ? "diária" : "diárias"}
                    </b>
                  </span>
                </div>
              )}
              {!prep.reserved && prep.slots.limit !== null && (
                <div>
                  <span>Vagas ocupadas hoje</span>
                  <span>
                    {prep.slots.used} de {prep.slots.limit} →{" "}
                    <b>
                      {prep.slots.used + 1} de {prep.slots.limit}
                    </b>
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Drawer>
  );
}

/* ---------- Registrar saída ---------- */

function ExitDrawer({
  appointmentId,
  onClose,
  onDone,
}: {
  appointmentId: string | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const toast = useToast();
  const [loaded, setPrep] = useState<ExitPrep | null>(null);
  const prep = loaded && loaded.appointmentId === appointmentId ? loaded : null;
  const [pick, setPick] = useState<Bringer>({ kind: "tutor", name: "" });
  const [name, setName] = useState("");
  const [doc, setDoc] = useState("");
  const [phoneOk, setPhoneOk] = useState(false);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!appointmentId) return;
    crecheApi.exitPrep(appointmentId).then(
      (p) => {
        setPrep(p);
        setPick({ kind: "tutor", name: p.pickups[0]?.name ?? "" });
        setName("");
        setDoc("");
        setPhoneOk(false);
        setTime(p.suggestedTime);
      },
      (e) => toast(friendly(e), "error"),
    );
  }, [appointmentId, toast]);

  const outro = pick.kind === "outro";
  const who = outro ? name.trim() : pick.name;
  const canSubmit = !!prep && !!who && (!outro || (!!doc.trim() && phoneOk));
  const stay = prep ? `${Math.floor(prep.stayedMinutes / 60)}h${String(prep.stayedMinutes % 60).padStart(2, "0")}` : "";

  async function submit() {
    if (!prep || !appointmentId || busy) return;
    setBusy(true);
    try {
      await crecheApi.exit({
        appointmentId,
        pickup: { kind: pick.kind, name: who, doc: outro ? doc : null },
        phoneConfirmed: phoneOk,
        time,
      });
      onDone(`Saída de ${prep.pet.name} registrada.`);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={!!appointmentId}
      title="Registrar saída"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton
            busy={busy}
            disabled={!canSubmit}
            onClick={submit}
          >{`Confirmar saída ${prep ? `d${/a$/i.test(prep.pet.name) ? "a" : "o"} ${prep.pet.name}` : ""}`}</ActionButton>
        </>
      }
    >
      {!prep ? (
        <Skeletons count={3} height={80} />
      ) : (
        <>
          <div className="cr-pet-head">
            <Avatar name={prep.pet.name} size={52} />
            <div>
              <h3>{prep.pet.name}</h3>
              <p>{prep.pet.breed || "Sem raça informada"}</p>
              <p>
                Chegou às {prep.arrivedAt}
                {prep.arrivedBy ? ` com ${prep.arrivedBy}` : ""} · {stay} na creche
              </p>
            </div>
          </div>
          <fieldset className="cr-choices">
            <legend>Quem veio buscar</legend>
            {prep.pickups.map((b) => (
              <label key={b.name} className={!outro && pick.name === b.name ? "on" : ""}>
                <input
                  type="radio"
                  name="pick"
                  checked={!outro && pick.name === b.name}
                  onChange={() => setPick({ kind: b.kind, name: b.name })}
                />
                <span>
                  <strong>{b.name}</strong>
                  <small>{b.label}</small>
                </span>
              </label>
            ))}
            <label className={outro ? "on" : ""}>
              <input type="radio" name="pick" checked={outro} onChange={() => setPick({ kind: "outro", name: "" })} />
              <span>
                <strong>Outra pessoa</strong>
                <small>Não está na lista de autorizados</small>
              </span>
            </label>
          </fieldset>
          {outro && (
            <>
              <div className="cr-two">
                <label className="field">
                  <span>Nome de quem veio</span>
                  <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="field">
                  <span>Documento</span>
                  <input
                    className="input"
                    value={doc}
                    maxLength={40}
                    onChange={(e) => setDoc(e.target.value)}
                    placeholder="RG ou CPF"
                  />
                </label>
              </div>
              <div className="cr-alert warn">
                <div>
                  <strong>Ligue para {prep.pet.tutorName.split(" ")[0]} antes de entregar</strong>
                  <p>Só entregue {prep.pet.name} depois que o tutor confirmar. A ligação fica anotada na visita.</p>
                </div>
                {prep.pet.tutorPhone && (
                  <a className="btn ghost" href={`tel:${prep.pet.tutorPhone}`}>
                    Ligar
                  </a>
                )}
              </div>
              <label className={`cr-check${phoneOk ? " on" : ""}`}>
                <input type="checkbox" checked={phoneOk} onChange={(e) => setPhoneOk(e.target.checked)} />
                <span>
                  <strong>{prep.pet.tutorName.split(" ")[0]} confirmou por telefone</strong>
                  <small>Anotado às {time || "agora"} com o seu nome</small>
                </span>
              </label>
            </>
          )}
          <label className="field">
            <span>Horário de saída</span>
            <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </>
      )}
    </Drawer>
  );
}

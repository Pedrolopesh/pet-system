"use client";

import type { EntryPrep, ExitPrep, Hoje, HojeSearchHit } from "@petsystem/contracts";
import { DEFAULT_ROOMS, needsSingle, shortVaccineName, weekPlanText } from "@petsystem/contracts";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Component, type ReactNode, useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Avatar, EmptyState, Skeletons } from "@/components/ui";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";
import { Planta } from "./Planta";
import { Quadro } from "./Quadro";

const LONG = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const SHORT_MONTH = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const shortTitle = (day: string) => cap(SHORT_MONTH.format(new Date(`${day}T12:00:00Z`)).replace(/\./g, ""));

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * "Às 12h40: 4 a caminho, 2 na porta, 14 na casa. Ainda cabem 6 na creche e 4 no hotel."
 * Os números são os das colunas (banho incluído): o texto e o quadro nunca divergem.
 */
export function resumo(data: Hoje): string {
  const free = (u: { used: number; limit: number | null }) => (u.limit === null ? null : Math.max(0, u.limit - u.used));
  if (data.isToday === false)
    return `${data.arrivals.length} esperados, ${data.present.length} na casa, ${data.departed.length} já foram.`;
  // Uma linha só: os números por etapa já estão nos títulos das colunas e nas abas.
  const c = free(data.slots);
  const b = free(data.boardingSlots);
  // Quadro A2 01: "Às 12h40, 14 na casa. Ainda cabem 6 na creche e 4 no hotel."
  const hora = horaDoQuadro(data.now);
  const casa = `${hora ? `Às ${hora}, ` : ""}${data.present.length} na casa`;
  if (c !== null && b !== null) return `${casa}. Ainda cabem ${c} na creche e ${b} no hotel.`;
  if (c !== null) return `${casa}. Ainda cabem ${c} na creche.`;
  if (b !== null) return `${casa}. Ainda cabem ${b} no hotel.`;
  return `${casa}.`;
}

/** "12h40" no horário de Brasília, para o texto não depender do fuso de quem abre. */
function horaDoQuadro(iso: string | undefined): string | null {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return null;
  const p = new Intl.DateTimeFormat("pt-BR", { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).formatToParts(t);
  const get = (k: string) => p.find((x) => x.type === k)?.value ?? "";
  return `${Number(get("hour"))}h${get("minute")}`;
}

const NO_VACCINE = { state: "sem_registro", label: "Sem carteira", vaccine: null, dueDay: null, days: null } as const;
const NO_SLOTS = { used: 0, limit: null };

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Vacinas para renovar a partir das etiquetas do quadro (pet com vacina vencida ou a vencer). */
function fromBoard(pets: Hoje["arrivals"]): Hoje["vaccinesToRenew"] {
  const seen = new Set<string>();
  const due = pets.filter((p) => {
    const ok = (p.vaccine.state === "vencida" || p.vaccine.state === "vence_em_breve") && !seen.has(p.petId);
    seen.add(p.petId);
    return ok;
  });
  const items = due.slice(0, 5).map((p) => {
    const what = p.vaccine.vaccine ? shortVaccineName(p.vaccine.vaccine) : "Vacina";
    const d = p.vaccine.dueDay ? dm(p.vaccine.dueDay) : "";
    return {
      petId: p.petId,
      name: p.petName,
      tutorName: p.tutorName,
      species: p.species,
      breed: p.breed,
      state: p.vaccine.state === "vencida" ? ("vencida" as const) : ("vence_em_breve" as const),
      vaccine: p.vaccine.vaccine,
      dueDay: p.vaccine.dueDay,
      days: p.vaccine.days,
      text: p.vaccine.state === "vencida" ? `${what} venceu em ${d}` : `${what} vence em ${d}`,
    };
  });
  return { total: due.length, names: due.slice(0, 3).map((p) => p.petName), items };
}

/** Resposta incompleta (ex.: servidor mais antigo) não derruba a tela: o que falta vira vazio. */
export function normalizeHoje(raw: Partial<Hoje> | null | undefined): Hoje {
  const r = raw ?? {};
  const pets = (list: unknown) =>
    (Array.isArray(list) ? (list as Hoje["arrivals"]) : []).map((p) => ({
      ...p,
      vaccine: p.vaccine ?? NO_VACCINE,
      turma: p.turma ?? null,
      weightKg: p.weightKg ?? null,
    }));
  const arrivals = pets(r.arrivals);
  const present = pets(r.present);
  const ready = pets(r.ready);
  const departed = pets(r.departed);
  return {
    today: r.today ?? new Date().toISOString().slice(0, 10),
    now: r.now ?? new Date().toISOString(),
    inside: r.inside ?? present.length + ready.length,
    firstArrival: r.firstArrival ?? null,
    lastArrival: r.lastArrival ?? null,
    expected: r.expected ?? arrivals.length,
    nextExpected: r.nextExpected ?? null,
    slots: r.slots ?? NO_SLOTS,
    boardingSlots: r.boardingSlots ?? NO_SLOTS,
    vaccineProblems: r.vaccineProblems ?? { total: 0, expired: 0, soon: 0 },
    alert: r.alert ?? null,
    arrivals,
    present,
    ready,
    departed,
    left: r.left ?? departed.length,
    nextDays: Array.isArray(r.nextDays) ? r.nextDays : [],
    isToday: r.isToday ?? true,
    van: r.van ?? null,
    // Sem a planta vinda do servidor, vale o modelo pronto.
    planta: r.planta ?? { rooms: DEFAULT_ROOMS, custom: false },
    // Sem o bloco vindo do servidor, vale a mesma fonte das etiquetas: os pets do quadro.
    vaccinesToRenew: r.vaccinesToRenew ?? fromBoard([...arrivals, ...present, ...ready]),
    turmas: r.turmas ?? {
      day: r.today ?? "",
      daycare: r.slots ?? NO_SLOTS,
      turmas: [],
      semTurma: [],
      hotel: { used: 0, limit: null, pets: [] },
    },
  };
}

/** Se o quadro falhar ao desenhar, a página (menu e título) continua de pé. */
class QuadroBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ErroQuadro
        onRetry={() => {
          this.setState({ failed: false });
          this.props.onRetry();
        }}
      />
    );
  }
}

function ErroQuadro({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div className="quadro-erro" role="alert">
      <h2>Não deu para carregar o quadro do dia</h2>
      {message && <p>{message}</p>}
      <button type="button" className="btn" onClick={onRetry}>
        Tentar de novo
      </button>
    </div>
  );
}

/** Rótulo do serviço da visita, para a lista de esperados do estado vazio (01b). */
const SERVICO_ESPERADO: Record<Hoje["arrivals"][number]["line"], string> = {
  creche: "Creche",
  hospedagem: "Hotel",
  banho: "Banho",
};

/**
 * PET-180 (01b): nenhum pet chegou ainda (nenhum em "Na casa" nem "Pronto para sair").
 * Lista os esperados de hoje com hora, pet, tutor e serviço e destaca o Registrar entrada,
 * que abre a entrada do PET-53 (com a conferência de vacina do PET-67).
 */
function EstadoVazio01b({ data, onEntry }: { data: Hoje; onEntry: (petId: string, appointmentId?: string) => void }) {
  const primeiro = data.arrivals[0];
  return (
    <section className="quadro-vazio-01b" data-testid="estado-vazio-01b" aria-labelledby="vazio-01b-titulo">
      <h2 id="vazio-01b-titulo">Nenhum pet chegou ainda</h2>
      <p className="quadro-vazio-01b-sub">0 na casa agora. Os esperados de hoje:</p>
      {data.arrivals.length ? (
        <ul className="quadro-vazio-01b-lista">
          {data.arrivals.map((p) => (
            <li key={p.appointmentId}>
              <span className="num quadro-vazio-01b-hora">{p.time}</span>
              <span className="quadro-vazio-01b-quem">
                <strong>{p.petName}</strong>
                <small>
                  {p.tutorName} · {SERVICO_ESPERADO[p.line]}
                </small>
              </span>
              <button type="button" className="btn sm" aria-label={`Dar entrada de ${p.petName}`} onClick={() => onEntry(p.petId, p.appointmentId)}>
                Dar entrada
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quadro-vazio-01b-sub">Nenhum pet esperado para hoje.</p>
      )}
      {primeiro && (
        <button type="button" className="btn quadro-vazio-01b-registrar" onClick={() => onEntry(primeiro.petId, primeiro.appointmentId)}>
          Registrar entrada
        </button>
      )}
      {/* PET-207: leva ao dia na agenda; não cria agendamento nem registra entrada. */}
      <Link className="btn ghost quadro-vazio-01b-agenda" href="/app/agenda/">
        Abrir agenda
      </Link>
    </section>
  );
}

export function HojeCreche() {
  const toast = useToast();
  const [data, setData] = useState<Hoje | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [hits, setHits] = useState<HojeSearchHit[] | null>(null);
  const searchParams = useSearchParams();
  const [entry, setEntry] = useState<{ petId: string; appointmentId?: string } | null>(() => {
    const id = searchParams.get("entrada");
    return id ? { petId: id } : null;
  });
  const [exit, setExit] = useState<string | null>(null);
  const [visao, setVisao] = useState<"quadro" | "planta">(() => (searchParams.get("visao") === "planta" ? "planta" : "quadro"));

  /** A visão vai para o endereço (?visao=planta): dá para abrir, recarregar e compartilhar a Planta. */
  const choose = (v: "quadro" | "planta") => {
    setVisao(v);
    const url = new URL(window.location.href);
    if (v === "planta") url.searchParams.set("visao", "planta");
    else url.searchParams.delete("visao");
    window.history.replaceState(null, "", url);
  };

  const load = useCallback(
    () =>
      crecheApi.hoje(day ?? undefined).then(
        (d) => {
          setData(normalizeHoje(d));
          setError("");
        },
        (e) => setError(friendly(e)),
      ),
    [day],
  );
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    // Falha não é "sem resultado": sem hits, o estado vazio 01d não aparece.
    const t = setTimeout(() => crecheApi.busca(q).then(setHits, () => setHits(null)), 250);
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

  return (
    <div className="cr quadro-pagina">
      <div className={`quadro-topo${buscaAberta || query ? " busca-aberta" : ""}`}>
        <div className="cr-search">
          {/* Celular: a busca fica recolhida num ícone para o primeiro pet aparecer logo (PET-156). */}
          <button
            type="button"
            className="btn ghost quadro-busca-abrir"
            aria-label="Abrir a busca"
            aria-expanded={buscaAberta || !!query}
            onClick={() => setBuscaAberta((v) => !v)}
          >
            <Icon name="search" size={20} />
            <span className="quadro-busca-txt">Buscar</span>
          </button>
          <label className="quadro-busca">
            <Icon name="search" size={18} />
            <input
              className="input"
              type="search"
              placeholder="Buscar pet ou tutor"
              aria-label="Buscar pet ou tutor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {shownHits && (
            <ul className="cr-hits" role="listbox">
              {shownHits.length === 0 && (
                <li className="cr-hit-empty">
                  <span>Nenhum pet encontrado para “{query.trim()}”.</span>
                  <Link className="btn sm" href="/app/clientes/?novo=1">
                    Cadastrar pet novo
                  </Link>
                </li>
              )}
              {shownHits.map((h) => (
                <li key={h.petId}>
                  <button
                    type="button"
                    onClick={() =>
                      h.state === "na_creche" && h.appointmentId ? setExit(h.appointmentId) : setEntry({ petId: h.petId, ...(h.appointmentId ? { appointmentId: h.appointmentId } : {}) })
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
        <div className="quadro-dia">
          <button
            type="button"
            className="btn ghost quadro-seta quadro-seta-ant"
            aria-label="Dia anterior"
            disabled={!data}
            onClick={() => data && setDay(addDays(data.today, -1))}
          >
            <Icon name="left" size={18} />
          </button>
          <button
            type="button"
            className="btn ghost quadro-seta quadro-seta-prox"
            aria-label="Próximo dia"
            disabled={!data}
            onClick={() => data && setDay(addDays(data.today, 1))}
          >
            <Icon name="right" size={18} />
          </button>
        </div>
        <div className="quadro-titulo">
          <h1>
            {data ? (
              <>
                <span className="quadro-data-long">{cap(LONG.format(new Date(`${data.today}T12:00:00Z`)).replace("-feira", ""))}</span>
                <span className="quadro-data-short" aria-hidden="true">{shortTitle(data.today)}</span>
              </>
            ) : (
              "Hoje"
            )}
          </h1>
          {data && <p>{resumo(data)}</p>}
          {data && data.isToday === false && (
            <button type="button" className="quadro-voltar" onClick={() => setDay(null)}>
              Voltar para hoje
            </button>
          )}
        </div>
        <div className="quadro-visao" role="group" aria-label="Como ver o dia">
          {(["quadro", "planta"] as const).map((v) => (
            <button key={v} type="button" className={`quadro-visao-btn${visao === v ? " on" : ""}`} aria-pressed={visao === v} aria-label={v === "quadro" ? "Quadro" : "Planta"} onClick={() => choose(v)}>
              <Icon name={v} size={18} /> <span className="quadro-visao-txt">{v === "quadro" ? "Quadro" : "Planta"}</span>
            </button>
          ))}
        </div>
        <div className="quadro-diarios">
          <Link className="btn ghost quadro-diario" href="/app/diario/" aria-label="Escrever no diário">
            <Icon name="edit" size={18} /> <span className="quadro-diario-txt"><span className="quadro-txt-longo">Escrever no diário</span><span className="quadro-txt-curto" aria-hidden="true">Diário</span></span>
          </Link>
        </div>
      </div>

      {error && !data && <ErroQuadro message={error} onRetry={() => void load()} />}
      {error && data && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <Skeletons count={3} height={120} />}
      {data && !error && data.isToday !== false && data.present.length === 0 && data.ready.length === 0 && data.arrivals.length > 0 && (
        <EstadoVazio01b data={data} onEntry={(petId, appointmentId) => setEntry({ petId, ...(appointmentId ? { appointmentId } : {}) })} />
      )}
      {/* PET-207: sem ninguém na casa, pronto nem esperado, vale a agenda livre; o 01b não aparece junto. */}
      {data && !error && data.isToday !== false && data.present.length === 0 && data.ready.length === 0 && data.arrivals.length === 0 && (
        <section className="quadro-vazio-01b" data-testid="agenda-livre">
          <EmptyState icon="calendar" title="Agenda livre pelo resto do dia" text="Nenhum atendimento por vir hoje." />
        </section>
      )}
      {data && (
        <QuadroBoundary onRetry={() => void load()}>
          {visao === "planta" ? (
            <Planta data={data} onChanged={done} onGoQuadro={() => choose("quadro")} />
          ) : (
            <Quadro data={data} onEntry={(petId, appointmentId) => setEntry({ petId, ...(appointmentId ? { appointmentId } : {}) })} onExit={setExit} onChanged={done} />
          )}
        </QuadroBoundary>
      )}

      <EntryDrawer petId={entry?.petId ?? null} appointmentId={entry?.appointmentId ?? null} onClose={() => setEntry(null)} onDone={done} />
      <ExitDrawer appointmentId={exit} onClose={() => setExit(null)} onDone={done} />
    </div>
  );
}

/* ---------- Registrar entrada ---------- */

type Bringer = { kind: "tutor" | "autorizado" | "outro"; name: string };

export function EntryDrawer({
  petId,
  appointmentId,
  onClose,
  onDone,
}: {
  petId: string | null;
  appointmentId: string | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const toast = useToast();
  const [loaded, setPrep] = useState<EntryPrep | null>(null);
  const prep = loaded && loaded.petId === petId && (!appointmentId || loaded.appointmentId === appointmentId) ? loaded : null;
  const [bringer, setBringer] = useState<Bringer>({ kind: "tutor", name: "" });
  const [other, setOther] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [belongings, setBelongings] = useState("");
  const [action, setAction] = useState<"" | "conferida" | "entrar" | "nao_receber">("");
  const [reason, setReason] = useState("");
  const [billing, setBilling] = useState<"pacote" | "avulsa">("pacote");
  const [busy, setBusy] = useState(false);

  // PET-129: o erro aparece dentro da gaveta (o aviso no canto fica por baixo dela).
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!petId) return;
    crecheApi.entryPrep(petId, appointmentId ?? undefined).then(
      (p) => {
        if (p.petId !== petId || (appointmentId && p.appointmentId !== appointmentId)) {
          setError("Esta reserva não é de hoje. A entrada só vale para as reservas do dia: remarque para hoje ou registre a entrada no dia.");
          setLoadFailed(true);
          return;
        }
        setPrep(p);
        setBringer({ kind: "tutor", name: p.bringers[0]?.name ?? "" });
        setOther("");
        setTime(p.suggestedTime);
        setNote("");
        setBelongings("");
        setAction("");
        setReason("");
        setTried(false);
        setBilling(p.balance ? "pacote" : "avulsa");
      },
      (e) => {
        setError(friendly(e));
        setLoadFailed(true);
      },
    );
  }, [petId, appointmentId, attempt]);

  const retry = () => {
    setError("");
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  };
  const close = () => {
    setError("");
    setLoadFailed(false);
    onClose();
  };

  const expired = prep?.vaccine.state === "vencida";
  const soon = prep?.vaccine.state === "vence_em_breve";
  const who = bringer.kind === "outro" ? other.trim() : bringer.name;
  const needAction = expired && action === "";
  const needReason = expired && (action === "entrar" || action === "conferida") && !reason.trim();
  const noSlot = !!prep && !prep.reserved && prep.slots.limit !== null && prep.slots.used >= prep.slots.limit;
  const noSlotBlocks = noSlot && !(expired && action === "nao_receber");
  // O botão responde sempre: o que falta aparece escrito junto do campo, não fica um botão mudo.
  const missing = !prep
    ? ""
    : !who
      ? "Diga quem trouxe o pet."
      : needAction
        ? "Escolha o que aconteceu com a vacina vencida: carteira conferida, entrar mesmo assim ou não receber hoje."
        : needReason
          ? "Escreva o motivo da entrada com a vacina vencida."
          : noSlotBlocks
            ? "Não há vaga livre hoje. Libere uma vaga ou escolha não receber hoje."
            : "";

  async function submit() {
    if (!prep || busy) return;
    if (missing) {
      setTried(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await crecheApi.entry({
        petId: prep.petId,
        appointmentId: prep.appointmentId,
        bringer: { kind: bringer.kind, name: who },
        time,
        note,
        belongings,
        vaccine: expired && action ? { action, reason } : null,
        billing,
      });
      onDone(
        res.received
          ? `Entrada de ${prep.pet.name} registrada.`
          : `${prep.pet.name} não foi recebido hoje; a vaga foi liberada.`,
      );
    } catch (e) {
      setError(friendly(e));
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
    : prep && !prep.reserved
      ? "Registrar entrada sem reserva"
      : `Confirmar entrada ${prep ? `d${/a$/i.test(prep.pet.name) ? "a" : "o"} ${prep.pet.name}` : ""}`;

  return (
    <Drawer
      open={!!petId}
      title="Registrar entrada"
      onClose={close}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={close}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={!prep} onClick={submit}>
            {label}
          </ActionButton>
        </>
      }
    >
      {error && (
        <div className="cr-alert warn" role="alert">
          <div>
            <strong>{error}</strong>
          </div>
          {loadFailed && (
            <button type="button" className="btn ghost" onClick={retry}>
              Tentar de novo
            </button>
          )}
        </div>
      )}
      {!prep ? (
        loadFailed ? null : <Skeletons count={3} height={80} />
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
                  <p>Ele pode entrar se houver vaga livre no dia. A entrada fica marcada como sem reserva.</p>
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

          {/* PET-181 (02d): só lido do pacote do PET-44; não trava a entrada e nada é cobrado aqui. */}
          {prep.noBalance && (
            <div className="cr-alert warn" data-testid="aviso-02d">
              <div>
                <strong>Pacote sem saldo</strong>
                <p>A entrada é registrada e fica marcada como sem saldo. Nada é cobrado agora.</p>
              </div>
              {/* 07b: abre o mesmo painel de venda e renovação, já com este pet. */}
              <Link className="btn sm" href={`/app/pacotes/?pet=${prep.petId}`}>
                Renovar pacote agora
              </Link>
            </div>
          )}

          {expired && (
            <fieldset className="cr-choices">
              <legend>O que aconteceu</legend>
              {(
                [
                  [
                    "conferida",
                    "Carteira conferida",
                    "O tutor mostrou a carteira nova. Anote o motivo e atualize a data na ficha.",
                  ],
                  ["entrar", "Entrar mesmo assim", "O motivo fica anotado na visita e na ficha do pet."],
                  ["nao_receber", "Não receber hoje", "A vaga é liberada e o pacote não baixa."],
                ] as const
              )
                .filter(([v]) => !(v !== "nao_receber" && prep.blockExpiredVaccine))
                .map(([v, t, d]) => (
                  <label key={v} className={action === v ? "on" : ""}>
                    <input type="radio" name="vac" checked={action === v} onChange={() => setAction(v)} />
                    <span>
                      <strong>{t}</strong>
                      <small>{d}</small>
                    </span>
                  </label>
                ))}
              {action !== "" && action !== "nao_receber" && (
                <label className="field">
                  <span>Motivo (obrigatório)</span>
                  <input
                    className="input"
                    value={reason}
                    maxLength={200}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ex.: vacina marcada para 17/12, mostrou o agendamento"
                  />
                </label>
              )}
              {tried && missing && (needAction || needReason) && (
                <p className="cr-error" role="alert" ref={(el) => el?.scrollIntoView?.({ block: "nearest" })}>
                  {missing}
                </p>
              )}
            </fieldset>
          )}
          {tried && missing && !(needAction || needReason) && (
            <p className="cr-error" role="alert" ref={(el) => el?.scrollIntoView?.({ block: "nearest" })}>
              {missing}
            </p>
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
              <span>Pertences (opcional)</span>
              <input
                className="input"
                value={belongings}
                maxLength={200}
                onChange={(e) => setBelongings(e.target.value)}
                placeholder="Ex.: 2 guias e ração"
              />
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

"use client";

import type { ReservePet, VagasDay, VagasDayDetail, VagasWeek, WaitEntry } from "@petsystem/contracts";
import { needsSingle, TURMA_LABEL, weekPlanText } from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { Avatar, Skeletons } from "@/components/ui";
import { crecheApi } from "@/lib/api";
import { ApiError } from "@/lib/http";
import { parseLimit, saveLimits } from "@/lib/limit";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";
import { FecharDia, reabrirDia } from "./FecharDia";
import { PetPicker } from "./PetPicker";

const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const LONG = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const at = (day: string) => new Date(`${day}T12:00:00Z`);
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const long = (day: string) => cap(LONG.format(at(day)));
const addDays = (day: string, n: number) => new Date(at(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const shortOf = (day: string) => `${SHORT[at(day).getUTCDay()]} ${Number(day.slice(8, 10))}`;
const dayName = (day: string) => LONG.format(at(day)).split(",")[0] ?? "";
const requested = (iso: string) =>
  new Date(iso)
    .toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    .replace(",", "");

function free(d: VagasDay): string {
  if (d.situation === "fechada" || d.situation === "so_hotel") return "Fechado";
  if (d.situation === "lotada") return "Lotado";
  return d.limit === null ? String(d.used) : `${d.limit - d.used} livres · ${d.used}/${d.limit}`;
}

/** Hoje em Brasília (UTC-3): a faixa começa nele e mostra os 7 dias seguintes. */
const hojeBr = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

function tone(d: VagasDay): string {
  if (d.situation === "lotada") return "danger";
  if (d.situation !== "aberta") return "muted";
  return d.limit !== null && d.limit - d.used <= Math.max(2, d.limit * 0.15) ? "warn" : "ok";
}

const SHOWN = 5;

export function VagasCreche() {
  const toast = useToast();
  const [week, setWeek] = useState<VagasWeek | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [detail, setDetail] = useState<VagasDayDetail | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [waitOpen, setWaitOpen] = useState(false);
  const [release, setRelease] = useState<string | null>(null);
  const { can } = useSession();
  const [limitOpen, setLimitOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [busyDia, setBusyDia] = useState(false);

  const loadWeek = useCallback(
    (from?: string) =>
      crecheApi.vagas(from).then(
        (w) => {
          setWeek(w);
          setDay((cur) =>
            cur && w.days.some((d) => d.day === cur) ? cur : (w.days.find((d) => d.isToday) ?? w.days[0]!).day,
          );
        },
        (e) => setError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void loadWeek(hojeBr());
  }, [loadWeek]);

  const loadDay = useCallback(() => {
    if (!day) return Promise.resolve();
    return crecheApi.vagasDay(day).then(setDetail, (e) => setError(friendly(e)));
  }, [day]);
  useEffect(() => {
    void loadDay();
  }, [loadDay]);

  const shownDetail = detail && detail.day === day ? detail : null;
  const refresh = async () => {
    await Promise.all([loadWeek(week?.from), loadDay()]);
  };

  async function reabrir(d: string) {
    setBusyDia(true);
    if (await reabrirDia(d, toast)) await refresh();
    setBusyDia(false);
  }

  const current = week?.days.find((d) => d.day === day) ?? null;
  const rows = shownDetail ? (all ? shownDetail.rows : shownDetail.rows.slice(0, SHOWN)) : [];
  const firstWaiting = shownDetail?.waiting.find((w) => w.next) ?? null;

  return (
    <div className="cr">
      <div className="vg-barra">
        <div className="vg-nav" role="group" aria-label="Semanas">
          <button type="button" className="btn ghost vg-seta" aria-label="Semana anterior" disabled={!week} onClick={() => week && void loadWeek(addDays(week.from, -7))}>
            ‹
          </button>
          <button type="button" className="btn ghost vg-hoje" disabled={!week} onClick={() => void loadWeek(hojeBr())}>
            Hoje
          </button>
          <button type="button" className="btn ghost vg-seta" aria-label="Próxima semana" disabled={!week} onClick={() => week && void loadWeek(addDays(week.from, 7))}>
            ›
          </button>
        </div>
        <div className="vg-limite">
          <span className="vg-limite-txt">
            {week
              ? week.limit === null
                ? "Limite da creche: sem limite cadastrado"
                : `Limite da creche: ${week.limit} pets por dia`
              : ""}
          </span>
          {can("manageShop") && (
            <button type="button" className="cr-link vg-alterar" onClick={() => setLimitOpen(true)}>
              Alterar limite
            </button>
          )}
        </div>
        <button type="button" className="btn vg-reservar" onClick={() => setReserving(true)}>
          Reservar vaga
        </button>
      </div>

      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!week && !error && <Skeletons count={2} height={120} />}
      {week && (
        <>
          <div className="cr-week" role="tablist" aria-label="Dias da semana">
            {week.days.map((d) => (
              <button
                key={d.day}
                type="button"
                role="tab"
                aria-selected={d.day === day}
                className={`cr-day ${tone(d)}${d.day === day ? " on" : ""}`}
                onClick={() => {
                  setDay(d.day);
                  setAll(false);
                }}
              >
                <span className="cr-day-top">
                  <b>{shortOf(d.day)}</b>
                  {d.isToday && <i className="cr-pill info">Hoje</i>}
                </span>
                <strong>{free(d)}</strong>
                {(d.situation === "fechada" || d.situation === "so_hotel" || d.limit === null) && (
                  <small>{d.limit === null && d.situation === "aberta" ? "Sem limite" : "Creche não abre"}</small>
                )}
                <span className="cr-bar">
                  <i style={{ width: d.limit ? `${Math.min(100, (d.used / d.limit) * 100)}%` : 0 }} />
                </span>
                {d.waiting > 0 && <em>{d.waiting} na espera</em>}
              </button>
            ))}
          </div>

          {current && (
            <section className="cr-card" aria-label={long(current.day)}>
              <header>
                <div>
                  <h3>{long(current.day)}</h3>
                  <p>
                    {current.limit === null
                      ? `${current.used} vagas reservadas`
                      : `${current.used} de ${current.limit} vagas reservadas`}
                    {current.waiting > 0
                      ? ` · ${current.waiting} ${current.waiting === 1 ? "pet" : "pets"} na lista de espera`
                      : ""}
                  </p>
                </div>
                <div className="vg-acoes-dia">
                  <button type="button" className="btn ghost" onClick={() => setWaitOpen(true)}>
                    Ver lista de espera
                  </button>
                  {can("manageShop") && (current.situation === "fechada" || current.situation === "so_hotel") && (
                    <button type="button" className="btn ghost" disabled={busyDia} onClick={() => void reabrir(current.day)}>
                      Reabrir o dia
                    </button>
                  )}
                  {can("manageShop") && current.situation !== "fechada" && current.situation !== "so_hotel" && (
                    <button type="button" className="btn ghost" onClick={() => setClosing(true)}>
                      Fechar o dia
                    </button>
                  )}
                </div>
              </header>

              {current.situation === "lotada" && (
                <div className="cr-alert warn" role="status">
                  <div>
                    <strong>Dia lotado</strong>
                    <p>
                      {firstWaiting
                        ? `Ao liberar uma vaga, a reserva é criada sozinha para a primeira da espera que ainda não tem diária (${firstWaiting.petName}, da ${firstWaiting.tutorName}).`
                        : "Ao liberar uma vaga, ela volta para quem pedir. Ponha na lista de espera quem quiser entrar."}
                      {current.canOverbook ?" Para encaixar acima do limite, use Reservar vaga." : ""}
                    </p>
                  </div>
                </div>
              )}
              {(current.situation === "fechada" || current.situation === "so_hotel") && (
                <div className="cr-alert" role="status">
                  <div>
                    <strong>Creche fechada neste dia</strong>
                    <p>{current.note || "O calendário marca este dia como sem creche."}</p>
                  </div>
                </div>
              )}

              {!shownDetail ? (
                <Skeletons count={3} height={56} />
              ) : shownDetail.rows.length === 0 ? (
                <div className="cr-empty-box">
                  <strong>Nenhuma reserva neste dia</strong>
                  <p>Use Reservar vaga para pôr o primeiro pet.</p>
                </div>
              ) : (
                <div className="cr-table" role="table" aria-label="Reservas do dia">
                  <div className="cr-row vg head" role="row">
                    <span>Pet</span>
                    <span>Tutor</span>
                    <span>Pacote · saldo agora</span>
                    <span>Vacina</span>
                    <span />
                  </div>
                  {rows.map((r) => (
                    <div key={r.appointmentId} className="cr-row vg" role="row">
                      <span className="cr-who">
                        <Avatar name={r.petName} size={40} />
                        <span>
                          <strong>{r.petName}</strong>
                          <small>{r.kind}</small>
                        </span>
                      </span>
                      <span>{r.tutorName}</span>
                      <span>{r.packageLabel}</span>
                      <span>
                        <i
                          className={`cr-pill ${r.vaccine.state === "vencida" ? "danger" : r.vaccine.state === "vence_em_breve" ? "warn" : r.vaccine.state === "sem_registro" ? "" : "ok"}`}
                        >
                          {r.vaccine.label}
                        </i>
                      </span>
                      <span>
                        {r.arrived ? (
                          <small>Na creche</small>
                        ) : (
                          <button type="button" className="btn sm ghost" onClick={() => setRelease(r.appointmentId)}>
                            Liberar vaga
                          </button>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {shownDetail && shownDetail.rows.length > SHOWN && (
                <button type="button" className="cr-more" onClick={() => setAll((v) => !v)}>
                  {all ? "Ver menos" : `Mostrando ${SHOWN} de ${shownDetail.rows.length} reservas · Ver todas`}
                </button>
              )}
            </section>
          )}
        </>
      )}

      <ReserveDrawer
        open={reserving}
        week={week}
        initialDay={day}
        onStale={() => void refresh()}
        onClose={() => setReserving(false)}
        onDone={(msg) => {
          setReserving(false);
          toast(msg, "ok");
          void refresh();
        }}
      />
      <WaitDrawer
        open={waitOpen}
        day={day}
        overbook={!!current?.canOverbook && current.situation === "lotada"}
        entries={shownDetail?.waiting ?? []}
        freeSpots={current && current.limit !== null ? Math.max(0, current.limit - current.used) : null}
        summary={
          current
            ? current.limit === null
              ? `${current.used} vagas reservadas`
              : `${current.used} de ${current.limit} vagas reservadas`
            : ""
        }
        onClose={() => setWaitOpen(false)}
        onChanged={() => void refresh()}
      />
      <ReleaseDialog
        row={shownDetail?.rows.find((r) => r.appointmentId === release) ?? null}
        day={day}
        next={firstWaiting}
        onClose={() => setRelease(null)}
        onDone={(msg) => {
          setRelease(null);
          toast(msg, "ok");
          void refresh();
        }}
      />
      <FecharDia
        open={closing}
        day={day ?? undefined}
        today={week?.today ?? hojeBr()}
        onClose={() => setClosing(false)}
        onDone={() => void refresh()}
      />
      <LimitDialog
        open={limitOpen}
        current={week?.limit ?? null}
        onClose={() => setLimitOpen(false)}
        onDone={() => {
          setLimitOpen(false);
          toast("Limite da creche atualizado.", "ok");
          void refresh();
        }}
      />
    </div>
  );
}

/* ---------- Reservar vaga ---------- */

function ReserveDrawer({
  open,
  week,
  initialDay,
  onClose,
  onDone,
  onStale,
}: {
  open: boolean;
  week: VagasWeek | null;
  initialDay: string | null;
  onClose: () => void;
  onDone: (msg: string) => void;
  onStale: () => void;
}) {
  const toast = useToast();
  const [petInfo, setPetInfo] = useState<ReservePet | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<"dia" | "semana">("dia");
  const [time, setTime] = useState("08:00");
  const [busy, setBusy] = useState(false);

  // PET-76: o contador do mensal é do dia escolhido, e o aceite da avulsa vale só para ele.
  const [planDay, setPlanDay] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<string | null>(null);

  const days = week ? week.days.filter((d) => d.day >= week.today) : [];
  const dayChoice = chosen ?? initialDay ?? days[0]?.day ?? null;

  useEffect(() => {
    if (!pick || !dayChoice) return;
    crecheApi.vagasPet(pick, dayChoice).then(
      (p) => (setPetInfo(p), setPlanDay(dayChoice)),
      (e) => toast(friendly(e), "error"),
    );
  }, [pick, dayChoice, toast]);

  const info = days.find((d) => d.day === dayChoice) ?? null;
  const closed = info?.situation === "fechada" || info?.situation === "so_hotel";
  const pet = pick && petInfo?.petId === pick ? petInfo : null;
  // Dia lotado ou turma do pet cheia (PET-120): os dois pedem encaixe ou espera, e cada limite
  // estourado precisa estar dentro do teto para o encaixe valer.
  const dayFull = info?.situation === "lotada";
  const turmaFull = (planDay === dayChoice && pet?.turmaFull) || null;
  const full = dayFull || !!turmaFull;
  const canOverbook = (!dayFull || !!info?.canOverbook) && (!turmaFull || turmaFull.canOverbook);
  const plan = pet && planDay === dayChoice ? (pet.plan ?? null) : null;
  const overPlan = !!plan && needsSingle(plan);
  const acceptKey = `${pick}-${dayChoice}`;
  const single = overPlan && accepted === acceptKey;

  const close = () => {
    setPick(null);
    setPetInfo(null);
    setChosen(null);
    setRepeat("dia");
    onClose();
  };

  async function submit(waitlist: boolean, confirmOverCapacity = false) {
    if (!pet || !dayChoice || busy) return;
    setBusy(true);
    try {
      const r = await crecheApi.reserve({
        petId: pet.petId,
        day: dayChoice,
        repeat: waitlist ? "dia" : repeat,
        time,
        waitlist,
        ...(single ? { single } : {}),
        ...(confirmOverCapacity ? { confirmOverCapacity } : {}),
      });
      setPick(null);
      setPetInfo(null);
      setChosen(null);
      setRepeat("dia");
      onDone(
        r.waitlisted
          ? `${pet.petName} entrou na lista de espera de ${dm(dayChoice)}.`
          : r.reserved.length > 1
            ? `${pet.petName} reservado em ${r.reserved.length} dias${r.skipped.length ? ` (${r.skipped.length} sem vaga ou com a creche fechada)` : ""}.`
            : `${pet.petName} reservado para ${dm(dayChoice)}.`,
      );
    } catch (e) {
      toast(friendly(e), "error");
      // O dia pode ter lotado (ou a regra mudado) depois que a tela abriu.
      if (e instanceof ApiError && e.status === 409) onStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Reservar vaga"
      onClose={close}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={close}>
            Cancelar
          </button>
          <ActionButton
            busy={busy}
            disabled={!pet || !dayChoice || full || closed || (overPlan && !single)}
            onClick={() => submit(false)}
          >
            {dayChoice ? `Reservar ${dayName(dayChoice).split("-")[0]}, ${dm(dayChoice)}` : "Reservar"}
          </ActionButton>
        </>
      }
    >
      {pet ? (
        <div className="cr-pet-head">
          <Avatar name={pet.petName} size={44} />
          <div>
            <h3>{pet.petName}</h3>
            <p>{[pet.breed, `tutor(a) ${pet.tutorName}`].filter(Boolean).join(" · ")}</p>
            <p>{pet.packageLabel}</p>
          </div>
          <button
            type="button"
            className="cr-link"
            onClick={() => {
              setPick(null);
              setPetInfo(null);
            }}
          >
            Trocar
          </button>
        </div>
      ) : (
        <PetPicker onPick={(h) => setPick(h.petId)} />
      )}

      <fieldset className="cr-choices">
        <legend>Dia</legend>
        <div className="cr-daypick">
          {days.slice(0, 7).map((d) => (
            <button
              key={d.day}
              type="button"
              className={`cr-day mini ${tone(d)}${d.day === dayChoice ? " on" : ""}`}
              onClick={() => setChosen(d.day)}
            >
              <b>{shortOf(d.day)}</b>
              <strong>{free(d)}</strong>
            </button>
          ))}
        </div>
      </fieldset>

      {plan && !closed && (
        <>
          <p className="cr-sub">Mensal: {weekPlanText(plan)}</p>
          {overPlan && (
            <label className={`cr-check${single ? " on" : ""}`}>
              <input type="checkbox" checked={single} onChange={(e) => setAccepted(e.target.checked ? acceptKey : null)} />
              <span>
                <strong>Reservar como diária avulsa</strong>
                <small>O plano já usou os dias desta semana.</small>
              </span>
            </label>
          )}
        </>
      )}

      {full && pet && (
        <div className="cr-alert warn over-capacity">
          <div>
            <strong>
              {dayFull
                ? `${cap(dayName(dayChoice!))} está lotada`
                : `Turma ${TURMA_LABEL[turmaFull!.turma]} lotada (${turmaFull!.used} de ${turmaFull!.limit})`}
            </strong>
            <p>
              {canOverbook
                ? `Você pode encaixar ${pet.petName} acima do limite ou pôr na lista de espera.`
                : `Nesse dia, ${pet.petName} só pode entrar na lista de espera.`}
            </p>
          </div>
          {canOverbook && (
            <button
              type="button"
              className="btn"
              disabled={busy || (overPlan && !single)}
              onClick={() => submit(false, true)}
            >
              Confirmar encaixe
            </button>
          )}
          <button type="button" className="btn ghost" disabled={busy} onClick={() => submit(true)}>
            Pôr na espera
          </button>
        </div>
      )}
      {closed && (
        <div className="cr-alert">
          <div>
            <strong>Creche fechada</strong>
            <p>Escolha outro dia.</p>
          </div>
        </div>
      )}

      <fieldset className="cr-choices">
        <legend>Repetir</legend>
        <label className={repeat === "dia" ? "on" : ""}>
          <input type="radio" name="rep" checked={repeat === "dia"} onChange={() => setRepeat("dia")} />
          <span>
            <strong>Só este dia</strong>
            <small>{dayChoice ? long(dayChoice).replace(/^./, (c) => c) : ""}</small>
          </span>
        </label>
        <label className={repeat === "semana" ? "on" : ""}>
          <input type="radio" name="rep" checked={repeat === "semana"} onChange={() => setRepeat("semana")} />
          <span>
            <strong>Toda semana</strong>
            <small>{dayChoice ? `Reserva fixa às ${dayName(dayChoice).split("-")[0]}s` : ""}</small>
          </span>
        </label>
      </fieldset>

      <label className="field">
        <span>Chegada prevista</span>
        <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>

      {info && info.limit !== null && !full && !closed && (
        <div className="cr-confirm">
          <p>Ao confirmar</p>
          <div>
            <span>
              Vagas de {dayName(dayChoice!).split("-")[0]!.toLowerCase()}, {dm(dayChoice!)}
            </span>
            <span>
              {info.used} de {info.limit} →{" "}
              <b>
                {info.used + 1} de {info.limit}
              </b>
            </span>
          </div>
        </div>
      )}
    </Drawer>
  );
}

/* ---------- Lista de espera ---------- */

function WaitDrawer({
  open,
  day,
  overbook,
  entries,
  freeSpots,
  summary,
  onClose,
  onChanged,
}: {
  open: boolean;
  day: string | null;
  overbook: boolean;
  entries: WaitEntry[];
  freeSpots: number | null;
  summary: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<{ petName: string; day: string } | null>(null);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!open) setAdded(null);
  }, [open]);

  async function remove(id: string) {
    setBusy(id);
    try {
      await crecheApi.removeWait(id);
      toast("Tirado da lista de espera.", "ok");
      onChanged();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy("");
    }
  }
  // 04d: "dar a vaga" abre o diálogo de confirmação, com a fila em ordem e a opção de avisar o tutor.
  const [giving, setGiving] = useState<string | null>(null);
  async function add(petId: string, petName: string) {
    if (!day) return;
    try {
      await crecheApi.addWait({ petId, day });
      toast(`${petName} entrou na lista de espera de ${dm(day)}.`, "ok");
      setAdded({ petName, day });
      setAdding(false);
      onChanged();
    } catch (e) {
      toast(friendly(e), "error");
    }
  }

  return (
    <Drawer
      open={open}
      title="Lista de espera"
      onClose={() => {
        setAdding(false);
        setAdded(null);
        onClose();
      }}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Fechar
          </button>
          <button type="button" className="btn" onClick={() => setAdding((v) => !v)}>
            Pôr outro pet na espera
          </button>
        </>
      }
    >
      <div>
        <h3>{day ? long(day) : ""}</h3>
        <p className="cr-sub">{summary}</p>
      </div>
      {added && !adding && (
        <p className="cr-alert ok com-icone" role="status">
          <Icon name="check" size={18} />
          <span>{`${added.petName} entrou na lista de espera de ${dm(added.day)}.`}</span>
        </p>
      )}
      {adding && <PetPicker label="Pet que vai para a espera" onPick={(h) => void add(h.petId, h.petName)} />}
      {entries.length === 0 ? (
        <div className="cr-empty-box">
          <strong>Ninguém na espera</strong>
          <p>Quem pedir um dia lotado aparece aqui, na ordem do pedido.</p>
        </div>
      ) : (
        <ul className="cr-list">
          {entries.map((e) => (
            <li key={e.id} className="cr-pet">
              <span className="cr-time">{e.position}</span>
              <Avatar name={e.petName} size={40} />
              <div className="cr-pet-id">
                <strong>{e.petName}</strong>
                <small>
                  {[e.breed, e.tutorName].filter(Boolean).join(" · ")} · pediu {requested(e.requestedAt)}
                </small>
                {e.notified ? (
                  <i className="cr-pill ok">Já avisada</i>
                ) : e.next ? (
                  <i className="cr-pill info">Próxima a receber a vaga</i>
                ) : null}
              </div>
              <button type="button" className="cr-link" disabled={busy === e.id} onClick={() => setGiving(e.id)}>
                Dar a vaga
              </button>
              <button type="button" className="cr-link" disabled={busy === e.id} onClick={() => void remove(e.id)}>
                Tirar
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="cr-sub">
        A ordem é a do pedido. Quando uma vaga for liberada, a Agenda pergunta se você quer avisar a primeira da lista.
      </p>
      <GiveSpotDialog
        open={giving !== null}
        day={day}
        entries={entries}
        firstId={giving}
        freeSpots={freeSpots}
        overbook={overbook}
        onClose={() => setGiving(null)}
        onDone={(msg) => {
          setGiving(null);
          toast(msg, "ok");
          onChanged();
        }}
      />
    </Drawer>
  );
}

/* ---------- Dar a vaga a quem está na fila (04d) ---------- */

function GiveSpotDialog({
  open,
  day,
  entries,
  firstId,
  freeSpots,
  overbook,
  onClose,
  onDone,
}: {
  open: boolean;
  day: string | null;
  entries: WaitEntry[];
  firstId: string | null;
  freeSpots: number | null;
  overbook: boolean;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [askSingle, setAskSingle] = useState(false);

  const chosenId = picked ?? firstId ?? entries[0]?.id ?? null;
  const chosen = entries.find((e) => e.id === chosenId) ?? null;

  const close = () => {
    setPicked(null);
    setError("");
    setAskSingle(false);
    onClose();
  };

  async function submit() {
    if (!chosen || busy) return;
    setBusy(true);
    setError("");
    try {
      await crecheApi.promote(chosen.id, askSingle, overbook, notify);
      setPicked(null);
      setAskSingle(false);
      onDone(
        notify
          ? `${chosen.petName} reservado. Avise ${chosen.tutorName} (o envio automático vem depois).`
          : `${chosen.petName} reservado.`,
      );
    } catch (e) {
      // Sem vaga livre (ou limite do mensal): o diálogo fica aberto e diz o que fazer.
      if (e instanceof ApiError && e.code === "WEEKLY_LIMIT") setAskSingle(true);
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={day ? `Dar a vaga de ${dayName(day).split("-")[0]}, ${dm(day)}` : "Dar a vaga"}
      onClose={close}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={close}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={!chosen} onClick={submit}>
            {chosen ? `${askSingle ? "Reservar como avulsa" : "Dar a vaga"} para ${chosen.petName}` : "Dar a vaga"}
          </ActionButton>
        </>
      }
    >
      <p className="cr-sub" data-testid="vagas-livres">
        {freeSpots === null
          ? "Sem limite de vagas neste dia."
          : freeSpots > 0
            ? `${freeSpots} ${freeSpots === 1 ? "vaga livre" : "vagas livres"} neste dia.`
            : "Nenhuma vaga livre neste dia. Libere uma reserva antes de dar a vaga."}
      </p>
      <fieldset className="cr-choices">
        <legend>Quem recebe a vaga (na ordem da fila)</legend>
        {entries.map((e) => (
          <label key={e.id} className={chosenId === e.id ? "on" : ""}>
            <input
              type="radio"
              name="give-spot"
              checked={chosenId === e.id}
              onChange={() => {
                setPicked(e.id);
                setError("");
              }}
            />
            <span>
              <strong>
                {e.position}. {e.petName}
              </strong>
              <small>{[e.breed, e.tutorName].filter(Boolean).join(" · ")}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <label className={`cr-check${notify ? " on" : ""}`}>
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <span>
          <strong>Avisar o tutor{chosen ? ` (${chosen.tutorName})` : ""}</strong>
          <small>Fica marcado e registrado. O envio do aviso é feito pela central de notificações.</small>
        </span>
      </label>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

/* ---------- Liberar vaga ---------- */

function ReleaseDialog({
  row,
  day,
  next,
  onClose,
  onDone,
}: {
  row: { appointmentId: string; petName: string; tutorName: string; fixed: boolean } | null;
  day: string | null;
  next: WaitEntry | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!row || busy) return;
    setBusy(true);
    try {
      const r = await crecheApi.release({ appointmentId: row.appointmentId, reason, notify: notify && !!next });
      setReason("");
      onDone(
        r.notified
          ? `Vaga liberada. ${r.notified.petName} (${r.notified.tutorName}) entrou na vaga: a reserva já foi criada e saiu da espera.`
          : "Vaga liberada.",
      );
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const first = row?.tutorName.split(" ")[0] ?? "";
  const bruna = next?.tutorName.split(" ")[0] ?? "";
  return (
    <Modal
      open={!!row}
      title={
        row && day
          ? `Liberar a vaga d${/a$/i.test(row.petName) ? "a" : "o"} ${row.petName} em ${dayName(day).split("-")[0]}, ${dm(day)}?`
          : "Liberar vaga"
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} onClick={submit}>
            {notify && next ? `Liberar e avisar ${bruna}` : "Liberar vaga"}
          </ActionButton>
        </>
      }
    >
      <p className="cr-sub">
        {row?.fixed
          ? "É uma reserva fixa: só este dia é liberado, os outros continuam."
          : "Era uma reserva só desse dia."}{" "}
        Nada é cobrado de {first}.
      </p>
      <label className="field">
        <span>Motivo (opcional)</span>
        <input
          className="input"
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ex.: o tutor avisou que não vem"
        />
      </label>
      {next && (
        <label className={`cr-check${notify ? " on" : ""}`}>
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          <span>
            <strong>
              Registrar o aviso a {next.tutorName}: a vaga vai para {next.petName}
            </strong>
            <small>{next.notified ? "Já foi avisada" : "A reserva dela é criada ao liberar a vaga"}</small>
          </span>
        </label>
      )}
    </Modal>
  );
}

/* ---------- Alterar limite ---------- */

function LimitDialog({
  open,
  current,
  onClose,
  onDone,
}: {
  open: boolean;
  current: number | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [typed, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const value = typed ?? (current === null ? "" : String(current));

  async function submit() {
    const parsed = parseLimit(value, "Pets por dia");
    if (!parsed.ok) {
      setProblem(parsed.message);
      return;
    }
    setProblem("");
    setBusy(true);
    try {
      if (!(await saveLimits({ daycareCapacity: parsed.value }))) return;
      setValue(null);
      onDone();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      title="Alterar limite da creche"
      onClose={() => {
        setValue(null);
        onClose();
      }}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} onClick={submit}>
            Salvar limite
          </ActionButton>
        </>
      }
    >
      <label className="field">
        <span>Pets por dia</span>
        <input
          className="input"
          type="text"
          inputMode="numeric"
          value={value}
          aria-invalid={!!problem}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Sem limite"
        />
        {problem && (
          <small className="field-error" role="alert">
            {problem}
          </small>
        )}
        <small>Vale para todos os dias, menos os que têm limite próprio em Vagas por dia.</small>
      </label>
    </Modal>
  );
}

export type { VagasDay };

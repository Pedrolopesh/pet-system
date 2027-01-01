"use client";

import type { Appointment, AppointmentStatus, ConfirmationAccess, Employee, Payment } from "@petsystem/contracts";
import { FINAL_STATUSES, LABELS, NEXT_STATUS, PAYMENTS } from "@petsystem/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BanhoPanel } from "@/components/app/BanhoPanel";
import { CarroNaAgenda } from "@/components/app/CarroNaAgenda";
import { OverCapacityPrompt, useOverCapacity } from "@/components/app/OverCapacity";
import { PlanOffer, usePlanOffer } from "@/components/app/PlanOffer";
import { FaixaServico, servicoDoAtendimento } from "@/components/CardServico";
import { Icon, type IconName } from "@/components/Icon";
import { EntryDrawer } from "@/components/creche/Hoje";
import { Modal } from "@/components/Modal";
import { Overlay } from "@/components/Overlay";
import { hasCreche } from "@/lib/theme";
import { accountApi, agendaApi, salesApi } from "@/lib/api";
import { hhmm, isPastDay, localIso, minuteOfDay, minutesOf, toDay } from "@/lib/dates";
import { brl, phone } from "@/lib/format";
import { ApiError } from "@/lib/http";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const STEP_ICON: Partial<Record<AppointmentStatus, IconName>> = {
  confirmado: "check",
  em_atendimento: "scissors",
  pronto: "bell",
  concluido: "check",
};
const SPECIES_ICON: Record<string, string> = { cao: "🐶", gato: "🐱", outro: "🐾" };
const TIME = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Detalhe do atendimento: avança o status, remarca e manda para o caixa. */
export function AppointmentDetail({
  appointment,
  employees,
  onClose,
  onChanged,
}: {
  appointment: Appointment | null;
  employees: Employee[];
  onClose: () => void;
  onChanged: (a: Appointment) => void;
}) {
  const { me } = useSession();
  const toast = useToast();
  const clinic = me?.shop.businessTypes.includes("clinica") ?? false;
  // PET-56 (PET-23): na creche o detalhe abre como painel sobre a tela, com película; sem creche fica o modal de sempre.
  const creche = hasCreche(me?.shop.businessTypes);
  const [busy, setBusy] = useState(false);
  const [asked, setConfirming] = useState<{ id: string; status: "faltou" | "cancelado" } | null>(null);
  const [error, setError] = useState("");
  const [moving, setMoving] = useState(false);
  const [draft, setDraft] = useState({ day: "", time: "", employeeId: "" });
  const a = appointment;
  // PET-76: a creche decide se o atendente confirma; quem não pode vê quem chamar.
  const [access, setAccess] = useState<ConfirmationAccess | null>(null);
  const asksConfirmation = creche && me?.user.role === "atendente" && a?.status === "agendado";
  useEffect(() => {
    if (asksConfirmation) accountApi.confirmation().then(setAccess, () => setAccess(null));
  }, [asksConfirmation]);
  const blocked = asksConfirmation && access?.canConfirm === false ? access : null;
  // PET-76: remarcar para outro dia conta na semana de destino, sem contar este atendimento.
  const newDay =
    moving && a?.service.occupiesSlot && a.service.serviceLine === "creche" && draft.day !== toDay(new Date(a.startsAt));
  const offer = usePlanOffer(newDay ? a.pet.id : null, draft.day, a?.id);

  // PET-129: começar a diária é dar entrada; a mesma gaveta da tela Hoje abre aqui, já preenchida.
  const [entering, setEntering] = useState(false);
  // A gaveta só vale para a reserva de hoje que ainda não entrou (agendado ou confirmado). Reserva de outro
  // dia e atendimento já em andamento seguem pelo status, como sempre.
  const needsEntry = (s: AppointmentStatus) =>
    !!a &&
    creche &&
    a.service.occupiesSlot &&
    !a.arrivedAt &&
    s === "em_atendimento" &&
    ["agendado", "confirmado"].includes(a.status) &&
    toDay(new Date(a.startsAt)) === toDay(new Date());

  // PET-129: cobrar pelo mesmo painel, com o valor do atendimento e a forma de pagamento.
  const [charging, setCharging] = useState(false);
  const [payment, setPayment] = useState<Payment>("pix");
  async function charge() {
    if (!a) return;
    const seller = employees.find((e) => e.id === a.employee?.id) ?? employees.find((e) => e.active && (e.role === "atendente" || e.role === "gerente")) ?? employees.find((e) => e.active);
    if (!seller) return setError("Cadastre um profissional ativo em Equipe para registrar a cobrança.");
    setBusy(true);
    setError("");
    try {
      await salesApi.create({
        items: [{ productId: a.service.id, qty: 1 }],
        clientId: a.client.id,
        petId: a.pet.id,
        employeeId: seller.id,
        payment,
        appointmentIds: [a.id],
      });
      setCharging(false);
      onChanged(await agendaApi.get(a.id));
      toast("Cobrança registrada.", "ok");
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function entryDone(msg: string) {
    setEntering(false);
    if (!a) return;
    try {
      onChanged(await agendaApi.get(a.id));
      toast(msg, "ok");
    } catch (e) {
      setError(friendly(e));
    }
  }

  async function setStatus(status: AppointmentStatus) {
    if (!a) return;
    if (needsEntry(status)) {
      setError("");
      setEntering(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      onChanged(await agendaApi.setStatus(a.id, status));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  function startMove() {
    if (!a) return;
    setDraft({ day: toDay(new Date(a.startsAt)), time: hhmm(minuteOfDay(a.startsAt)), employeeId: a.employee?.id ?? "" });
    setConfirming(null);
    setMoving(true);
  }

  const over = useOverCapacity([a?.id, draft.day, draft.time, draft.employeeId, offer.single].join("|"));

  async function saveMove(confirmOverCapacity: boolean) {
    if (!a) return;
    if (!draft.day) return setError("Escolha o novo dia.");
    if (isPastDay(draft.day)) return setError("Esse dia já passou. Escolha hoje ou um dia à frente no campo Dia.");
    setBusy(true);
    setError("");
    try {
      onChanged(
        await agendaApi.update(a.id, {
          startsAt: localIso(draft.day, minutesOf(draft.time)),
          employeeId: draft.employeeId || null,
          ...(offer.single ? { single: true } : {}),
          ...(confirmOverCapacity ? { confirmOverCapacity: true } : {}),
        }),
      );
      setMoving(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "WEEKLY_LIMIT") offer.reload();
      if (!over.take(e)) setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const final = a ? FINAL_STATUSES.includes(a.status) : true;
  const forward = a ? NEXT_STATUS[a.status].filter((s) => s !== "cancelado" && s !== "faltou") : [];
  // A confirmação vale só para o atendimento em que foi pedida.
  const confirming = asked && asked.id === a?.id ? asked.status : null;

  const close = () => {
    setConfirming(null);
    setMoving(false);
    setCharging(false);
    setError("");
    onClose();
  };

  const title = a ? `${a.pet.name} · ${a.service.name}` : "";
  const body = a && (
    <div className="appt-detail">
          {servicoDoAtendimento(a.service) && <FaixaServico servico={servicoDoAtendimento(a.service)!} />}
          <div className="pills-row">
            <div className={`status-pill st-${a.status}`}>{LABELS.status[a.status]}</div>
            {a.source === "online" && <span className="badge"><Icon name="link" size={12} /> Agendado pelo tutor</span>}
          </div>
          <dl>
            <div><dt>Quando</dt><dd>{TIME.format(new Date(a.startsAt))} até {hhmm(minuteOfDay(a.endsAt))}</dd></div>
            <div><dt>Profissional</dt><dd>{a.employee?.name ?? "Sem profissional"}</dd></div>
            <div><dt>Tutor</dt><dd className="appt-tutor"><strong>{a.client.name}</strong>{a.client.phone && <span className="num">{phone(a.client.phone)}</span>}</dd></div>
            <div><dt>Pet</dt><dd><span aria-hidden="true">{SPECIES_ICON[a.pet.species] ?? "🐾"}</span> {a.pet.name}{a.pet.breed ? ` · ${a.pet.breed}` : ""}</dd></div>
            <div><dt>Valor</dt><dd className="num">{brl(a.price)}</dd></div>
            {a.notes && <div className="full"><dt>Observações</dt><dd>{a.notes}</dd></div>}
          </dl>

          {a.service.serviceKind === "banho" && ["em_atendimento", "pronto", "concluido"].includes(a.status) && (
            <BanhoPanel appointment={a} onChanged={onChanged} />
          )}

          {a.withTransport && a.status !== "cancelado" && a.status !== "faltou" && <CarroNaAgenda appointmentId={a.id} />}

          {!final && !moving && (
            <div className="flow">
              {blocked && (
                <p className="muted small" role="status">
                  Quem confirma nesta creche é o dono ou o gerente: chame {blocked.approvers.join(" ou ")}.
                </p>
              )}
              {forward.filter((s) => !(blocked && s === "confirmado")).map((s) => (
                <button key={s} className="btn" disabled={busy} onClick={() => setStatus(s)}>
                  {STEP_ICON[s] && <Icon name={STEP_ICON[s]!} size={16} />} {s === "concluido" ? "Concluir sem cobrar" : a.service.serviceKind === "banho" && s === "em_atendimento" ? "Iniciar banho" : a.service.serviceKind === "banho" && s === "pronto" ? "Pet pronto" : LABELS.status[s]}
                </button>
              ))}
            </div>
          )}

          {moving && (
            <div className="form-grid move">
              <label className="field"><span>Dia</span><input className="input" type="date" value={draft.day} onChange={(e) => setDraft({ ...draft, day: e.target.value })} /></label>
              <label className="field"><span>Horário</span><input className="input" type="time" step={300} value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} /></label>
              <label className="field full"><span>Profissional</span>
                <select className="select" value={draft.employeeId} onChange={(e) => setDraft({ ...draft, employeeId: e.target.value })}>
                  <option value="">Sem profissional definido</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
              <PlanOffer offer={offer} />
              <div className="full form-actions">
                <button className="btn quiet" onClick={() => setMoving(false)}>Voltar</button>
                <button className="btn" disabled={busy || (offer.over && !offer.single)} onClick={() => void saveMove(false)}>Salvar novo horário</button>
              </div>
              <OverCapacityPrompt message={over.message} busy={busy} onConfirm={() => void saveMove(true)} />
            </div>
          )}
          {charging && a && (
            <div className="form-grid move" aria-label="Cobrar">
              <p className="full">Valor: <strong className="num">{brl(a.price)}</strong></p>
              <label className="field full"><span>Forma de pagamento</span>
                <select className="select" value={payment} onChange={(e) => setPayment(e.target.value as Payment)}>
                  {PAYMENTS.map((p) => <option key={p} value={p}>{LABELS.payment[p]}</option>)}
                </select>
              </label>
              <div className="full form-actions">
                <button className="btn quiet" onClick={() => setCharging(false)}>Voltar</button>
                <button className="btn" disabled={busy} onClick={() => void charge()}>Confirmar cobrança</button>
              </div>
            </div>
          )}
          {error && <p className="error" role="alert">{error}</p>}

          <div className="detail-actions">
            {clinic && a.employee && a.status !== "cancelado" && (
              <Link className="btn ghost" href={`/app/clinica/pet/?id=${a.pet.id}&atendimento=${a.id}`}><Icon name="stethoscope" size={16} /> Prontuário</Link>
            )}
            {creche && !a.saleId && a.status !== "cancelado" && a.status !== "faltou" && !charging && (
              <button className="btn ghost" disabled={busy} onClick={() => { setError(""); setCharging(true); }}><Icon name="cart" size={16} /> Cobrar</button>
            )}
            {!creche && !a.saleId && a.status !== "cancelado" && a.status !== "faltou" && (
              <Link className="btn ghost" href={`/app/vender/?atendimento=${a.id}`}><Icon name="cart" size={16} /> Cobrar no caixa</Link>
            )}
            {a.saleId && <span className="badge ok"><Icon name="check" size={14} /> Cobrado</span>}
            {!final && !moving && (
              <>
                <button className="btn quiet" onClick={startMove}><Icon name="clock" size={16} /> Remarcar</button>
                {NEXT_STATUS[a.status].includes("faltou") && <button className="btn quiet" disabled={busy} onClick={() => setConfirming({ id: a.id, status: "faltou" })}>Faltou</button>}
                <button className="btn quiet danger-text" disabled={busy} onClick={() => setConfirming({ id: a.id, status: "cancelado" })}>Cancelar</button>
              </>
            )}
            {!final && !moving && confirming && (
              <div className="confirm-status" role="alertdialog" aria-label="Confirmar mudança">
                <p>
                  {confirming === "cancelado"
                    ? `Cancelar o atendimento de ${a.pet.name}? A vaga e o horário ficam livres.`
                    : `Marcar que ${a.pet.name} faltou? O atendimento fica como falta.`}
                </p>
                <div className="form-actions">
                  <button className="btn ghost" disabled={busy} onClick={() => setConfirming(null)}>Voltar</button>
                  <button
                    className="btn danger"
                    disabled={busy}
                    onClick={async () => {
                      const next = confirming;
                      setConfirming(null);
                      await setStatus(next);
                    }}
                  >
                    {confirming === "cancelado" ? "Sim, cancelar" : "Sim, marcar falta"}
                  </button>
                </div>
              </div>
            )}
          </div>
    </div>
  );

  if (creche)
    return (
      <>
        <Overlay open={a !== null} title={title} onClose={close}>
          {body}
        </Overlay>
        <EntryDrawer
          petId={entering && a ? a.pet.id : null}
          appointmentId={entering && a ? a.id : null}
          onClose={() => setEntering(false)}
          onDone={(m) => void entryDone(m)}
        />
      </>
    );
  return (
    <Modal open={a !== null} title={title} onClose={close}>
      {body}
    </Modal>
  );
}

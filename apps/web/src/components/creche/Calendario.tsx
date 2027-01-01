"use client";

import type { CalendarItem, DayOccupancy } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Skeletons } from "@/components/ui";
import { calendarApi, capacityApi, noticesApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useServicos } from "@/lib/servicos";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
type Layer = "tudo" | "creche" | "hotel" | "transporte";
const LAYERS: [Layer, string][] = [
  ["tudo", "Tudo"],
  ["creche", "Creche"],
  ["hotel", "Hotel"],
  ["transporte", "Transporte"],
];

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 12)).toISOString().slice(0, 10);
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const covers = (i: CalendarItem, day: string) => i.startDay <= day && day <= (i.endDay ?? i.startDay);
const bar = (used: number, limit: number | null) => (limit ? Math.min(100, Math.round((used / limit) * 100)) : 0);
const tone = (used: number, limit: number | null) =>
  limit !== null && limit > 0 && used >= limit ? "full" : limit && used / limit >= 0.8 ? "high" : "";

/** Reservas de creche já marcadas nos dias de [from, to] que a tela tem carregados (soma dia a dia). */
export function reservasNoPeriodo(occ: Map<string, DayOccupancy>, from: string, to: string): number {
  let n = 0;
  for (const [day, o] of occ) if (day >= from && day <= (to < from ? from : to)) n += o.daycare.used;
  return n;
}

type Form = {
  kind: "evento" | "sem_creche" | "sem_transporte";
  title: string;
  startDay: string;
  endDay: string;
  description: string;
  notify: boolean;
};

export function CalendarioCreche() {
  const toast = useToast();
  const { can } = useSession();
  const servicos = useServicos();
  const canEdit = can("manageShop");
  const [now] = useState(() => new Date(Date.now() - 3 * 3_600_000));
  const [ym, setYm] = useState<[number, number]>([now.getUTCFullYear(), now.getUTCMonth()]);
  const todayIso = now.toISOString().slice(0, 10);
  const [layer, setLayer] = useState<Layer>("tudo");
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [occ, setOcc] = useState<Map<string, DayOccupancy>>(new Map());
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  // o aviso vale só para o tipo e o período em que foi dado; mudou algum, pede de novo
  const [aviso, setReservas] = useState<{ n: number; chave: string } | null>(null);
  const reservas = form && aviso && aviso.chave === `${form.kind}|${form.startDay}|${form.endDay}` ? aviso.n : null;

  const [y, m] = ym;
  const gridStart = useMemo(() => {
    const first = new Date(Date.UTC(y, m, 1, 12));
    return iso(y, m, 1 - first.getUTCDay());
  }, [y, m]);

  const load = useCallback(
    () =>
      Promise.all([calendarApi.list(), capacityApi.occupancy(gridStart, 42)]).then(
        ([list, o]) => {
          setItems(list);
          setOcc(new Map(o.map((d) => [d.day, d])));
          setError("");
        },
        (e) => setError(friendly(e)),
      ),
    [gridStart],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const cells = Array.from({ length: 42 }, (_, i) => {
    const day = iso(
      Number(gridStart.slice(0, 4)),
      Number(gridStart.slice(5, 7)) - 1,
      Number(gridStart.slice(8, 10)) + i,
    );
    return { day, inMonth: Number(day.slice(5, 7)) - 1 === m };
  });
  const rows = cells.slice(35).every((c) => !c.inMonth) ? 5 : 6;

  const shift = (n: number) =>
    setYm(([yy, mm]) => {
      const d = new Date(Date.UTC(yy, mm + n, 1));
      return [d.getUTCFullYear(), d.getUTCMonth()];
    });

  async function save(confirmed = false) {
    if (!form) return;
    if (form.kind === "sem_creche" && !confirmed) {
      const n = reservasNoPeriodo(occ, form.startDay, form.endDay || form.startDay);
      if (n > 0) {
        setReservas({ n, chave: `${form.kind}|${form.startDay}|${form.endDay}` });
        return;
      }
    }
    setReservas(null);
    setBusy(true);
    try {
      await calendarApi.create({
        kind: form.kind,
        startDay: form.startDay,
        endDay: form.endDay || null,
        title: form.title,
        description: form.description || null,
      });
      if (form.notify) {
        const label =
          form.kind === "evento" ? form.title : form.kind === "sem_creche" ? "Dia sem creche" : "Dia sem transporte";
        const when =
          form.endDay && form.endDay !== form.startDay
            ? `${dm(form.startDay)} a ${dm(form.endDay)}`
            : dm(form.startDay);
        await noticesApi.send({ text: `${label}: ${when}.`, day: form.startDay });
      }
      toast(form.notify ? "Salvo e tutores avisados." : "Salvo no calendário.", "ok");
      setForm(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    try {
      await calendarApi.remove(id);
      toast("Removido do calendário.", "ok");
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    }
  }

  const open = (kind: Form["kind"], day = selected ?? todayIso) =>
    setForm({ kind, title: "", startDay: day, endDay: "", description: "", notify: kind !== "evento" });
  const dayItems = selected && items ? items.filter((i) => covers(i, selected)) : [];
  const dayOcc = selected ? occ.get(selected) : undefined;

  return (
    <div className="cr">
      <PageHeader title="Calendário" subtitle="O mesmo calendário que o tutor vê, com vagas e transporte de cada dia">
        {canEdit && (
          <>
            <button type="button" className="btn ghost" onClick={() => open("evento", todayIso)}>
              Novo evento
            </button>
            <button type="button" className="btn" onClick={() => open("sem_creche", todayIso)}>
              Fechar um dia
            </button>
          </>
        )}
      </PageHeader>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      <div className="cal-bar">
        <h2>
          {MONTHS[m]} de {y}
        </h2>
        <button type="button" className="btn ghost sm" aria-label="Mês anterior" onClick={() => shift(-1)}>
          ‹
        </button>
        <button type="button" className="btn ghost sm" aria-label="Próximo mês" onClick={() => shift(1)}>
          ›
        </button>
        <button type="button" className="btn ghost sm" onClick={() => setYm([now.getUTCFullYear(), now.getUTCMonth()])}>
          Hoje
        </button>
        <div className="cal-layers" role="tablist">
          {LAYERS.filter(([k]) => (k !== "creche" || servicos.creche) && (k !== "hotel" || servicos.hotel)).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={layer === k}
              className={layer === k ? "on" : ""}
              onClick={() => setLayer(k)}
            >
              {l}
            </button>
          ))}
        </div>
        <span className="cal-legend">
          <i className="d red" />
          Fechada <i className="d amber" />
          Sem transporte <i className="d gray" />
          Ocupação
        </span>
      </div>
      {!items ? (
        <Skeletons count={4} height={90} />
      ) : (
        <div className="cal-grid" style={{ gridTemplateRows: `auto repeat(${rows}, minmax(96px, auto))` }}>
          {WEEK.map((w) => (
            <b key={w} className="cal-head">
              {w}
            </b>
          ))}
          {cells.slice(0, rows * 7).map(({ day, inMonth }) => {
            const o = occ.get(day);
            const its = items.filter((i) => covers(i, day));
            const closed = its.some((i) => i.kind === "sem_creche") || o?.daycare.limit === 0;
            const noVan = its.some((i) => i.kind === "sem_transporte") || o?.transport.limit === 0;
            const full = !closed && o && o.daycare.limit !== null && o.daycare.used >= o.daycare.limit;
            const ev = its.find((i) => i.kind === "evento");
            const tag = closed
              ? ["Fechada", "red"]
              : full
                ? ["Lotada", "redsoft"]
                : noVan
                  ? ["Sem transp.", "amber"]
                  : null;
            const show = (k: Layer) => layer === "tudo" || layer === k;
            return (
              <button
                key={day}
                type="button"
                disabled={!inMonth}
                onClick={() => setSelected(day)}
                className={`cal-cell${!inMonth ? " out" : ""}${closed ? " closed" : noVan && layer !== "creche" ? " novan" : ""}${day === todayIso ? " today" : ""}${selected === day ? " sel" : ""}`}
              >
                <span className="cal-d">
                  <b>{Number(day.slice(8))}</b>
                  {inMonth && tag && <i className={`cal-tag ${tag[1]}`}>{tag[0]}</i>}
                </span>
                {inMonth && closed && its.find((i) => i.kind === "sem_creche") && (
                  <span className="cal-ev red">{its.find((i) => i.kind === "sem_creche")!.title}</span>
                )}
                {servicos.creche && inMonth && o && !closed && show("creche") && (
                  <span className={`cal-use ${tone(o.daycare.used, o.daycare.limit)}`}>
                    <span className="cal-txt">
                    Creche {o.daycare.used}
                    {o.daycare.limit !== null ? `/${o.daycare.limit}` : ""}
                    </span>
                    <i>
                      <u style={{ width: `${bar(o.daycare.used, o.daycare.limit)}%` }} />
                    </i>
                  </span>
                )}
                {servicos.hotel && inMonth && o && show("hotel") && (
                  <span className={`cal-use ${tone(o.boarding.used, o.boarding.limit)}`}>
                    <span className="cal-txt">
                    Hotel {o.boarding.used}
                    {o.boarding.limit !== null ? `/${o.boarding.limit}` : ""}
                    </span>
                    <i>
                      <u style={{ width: `${bar(o.boarding.used, o.boarding.limit)}%` }} />
                    </i>
                  </span>
                )}
                {inMonth && o && !noVan && show("transporte") && layer === "transporte" && (
                  <span className={`cal-use ${tone(o.transport.used, o.transport.limit)}`}>
                    <span className="cal-txt">
                    Van {o.transport.used}
                    {o.transport.limit !== null ? `/${o.transport.limit}` : ""}
                    </span>
                    <i>
                      <u style={{ width: `${bar(o.transport.used, o.transport.limit)}%` }} />
                    </i>
                  </span>
                )}
                {inMonth && ev && <span className="cal-ev">{ev.title}</span>}
              </button>
            );
          })}
        </div>
      )}

      <Drawer
        open={!!selected}
        title={selected ? `${WEEK[new Date(`${selected}T12:00:00Z`).getUTCDay()]}, ${dm(selected)}` : ""}
        onClose={() => setSelected(null)}
        footer={
          canEdit && selected ? (
            <>
              <button type="button" className="btn ghost" onClick={() => open("evento", selected)}>
                Novo evento
              </button>
              <button type="button" className="btn" onClick={() => open("sem_creche", selected)}>
                Fechar este dia
              </button>
            </>
          ) : undefined
        }
      >
        {dayOcc && (
          <ul className="tq-prices">
            <li>
              <span>Creche</span>
              <b>
                {dayOcc.daycare.used}
                {dayOcc.daycare.limit !== null ? ` de ${dayOcc.daycare.limit}` : ""}
              </b>
            </li>
            {servicos.hotel && (<li>
              <span>Hotel</span>
              <b>
                {dayOcc.boarding.used}
                {dayOcc.boarding.limit !== null ? ` de ${dayOcc.boarding.limit}` : ""}
              </b>
            </li>)}
            <li>
              <span>Van</span>
              <b>
                {dayOcc.transport.used}
                {dayOcc.transport.limit !== null ? ` de ${dayOcc.transport.limit}` : ""}
              </b>
            </li>
          </ul>
        )}
        {canEdit && selected && (
          <Link className="btn ghost" href={`/app/avisos/?dia=${selected}`}>
            Avisar tutores
          </Link>
        )}
        <h3 className="tq-h2">No calendário do tutor</h3>
        {dayItems.length === 0 && <p className="cr-sub">Nada marcado para este dia.</p>}
        {dayItems.map((i) => (
          <div key={i.id} className="cal-item">
            <span>
              <strong>{i.title}</strong>
              {i.description && <small>{i.description}</small>}
              <small>{i.endDay ? `${dm(i.startDay)} a ${dm(i.endDay)}` : dm(i.startDay)}</small>
            </span>
            {canEdit && (
              <button type="button" className="btn ghost sm danger-text" onClick={() => void remove(i.id)}>
                Remover
              </button>
            )}
          </div>
        ))}
      </Drawer>

      <Drawer
        open={!!form}
        title={form?.kind === "evento" ? "Novo evento" : "Fechar um dia"}
        onClose={() => setForm(null)}
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => (setReservas(null), setForm(null))}>
              Cancelar
            </button>
            <ActionButton busy={busy} onClick={() => void save(reservas !== null)}>
              {reservas !== null ? "Fechar mesmo assim" : "Salvar"}
            </ActionButton>
          </>
        }
      >
        {form && (
          <div className="tq-stack">
            {reservas !== null && (
              <p className="cr-error" role="alert">
                Já há {reservas} {reservas === 1 ? "reserva de creche" : "reservas de creche"} nesse período. Fechar não
                cancela as reservas: avise os tutores ou remarque antes. Toque em Fechar mesmo assim para confirmar.
              </p>
            )}
            {form.kind !== "evento" && (
              <div className="tq-kind" role="radiogroup" aria-label="O que fecha">
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.kind === "sem_creche"}
                  className={form.kind === "sem_creche" ? "on" : ""}
                  onClick={() => setForm({ ...form, kind: "sem_creche" })}
                >
                  Sem creche
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.kind === "sem_transporte"}
                  className={form.kind === "sem_transporte" ? "on" : ""}
                  onClick={() => setForm({ ...form, kind: "sem_transporte" })}
                >
                  Sem transporte
                </button>
              </div>
            )}
            {form.kind === "evento" && (
              <label className="field">
                <span>Título</span>
                <input
                  className="input"
                  maxLength={80}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>
            )}
            <div className="cr-two">
              <label className="field">
                <span>Dia</span>
                <input
                  className="input"
                  type="date"
                  value={form.startDay}
                  onChange={(e) => setForm({ ...form, startDay: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Até (opcional)</span>
                <input
                  className="input"
                  type="date"
                  min={form.startDay}
                  value={form.endDay}
                  onChange={(e) => setForm({ ...form, endDay: e.target.value })}
                />
              </label>
            </div>
            {form.kind === "evento" && (
              <label className="field">
                <span>Descrição (opcional)</span>
                <textarea
                  className="input"
                  rows={3}
                  maxLength={500}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </label>
            )}
            <label className="tq-svc">
              <input
                type="checkbox"
                checked={form.notify}
                onChange={(e) => setForm({ ...form, notify: e.target.checked })}
              />
              <span>
                <strong>Avisar os tutores</strong>
                <small>Cria um aviso que aparece na área do tutor</small>
              </span>
            </label>
            <p className="cr-sub">Dia fechado não aceita novos pedidos de reserva.</p>
          </div>
        )}
      </Drawer>
    </div>
  );
}

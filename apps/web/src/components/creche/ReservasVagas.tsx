"use client";

import type { CalendarItem, DayOccupancy } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { calendarApi, capacityApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useServicos } from "@/lib/servicos";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const at = (day: string) => new Date(`${day}T12:00:00Z`);
const addDays = (day: string, n: number) => new Date(at(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** "Sex 25" */
export const diaCurto = (day: string) => `${SHORT[at(day).getUTCDay()]} ${Number(day.slice(8, 10))}`;
/** "25 de dezembro" */
export const diaLongo = (day: string) => `${Number(day.slice(8, 10))} de ${MESES[Number(day.slice(5, 7)) - 1]}`;
export const DIAS_MOSTRADOS = 6;

/** Linha de um dia: creche, hotel e van. Um recurso com limite 0 está fechado; van no limite é "Van cheia". */
export function linhaDoDia(o: DayOccupancy) {
  const crecheFechada = o.daycare.limit === 0;
  const vanCheia = o.transport.limit !== null && o.transport.limit > 0 && o.transport.used >= o.transport.limit;
  return {
    creche: crecheFechada ? "Creche fechada" : `${o.daycare.used} na creche`,
    crecheFechada,
    hotel: o.boarding.limit === 0 ? "Hotel fechado" : `${o.boarding.used} no hotel`,
    hotelFechado: o.boarding.limit === 0,
    /** Sem capacidade definida a linha não escreve nada: o aviso único fica acima da lista. */
    van:
      o.transport.limit === 0
        ? "Sem van"
        : o.transport.limit === null
          ? null
          : `Van ${o.transport.used}/${o.transport.limit}`,
    vanFechada: o.transport.limit === 0,
    vanCheia,
  };
}

/** Datas do calendário que fecham a creche (kind sem_creche), em ordem, com o motivo. */
export function diasFechados(items: CalendarItem[], from: string): { day: string; motivo: string }[] {
  const out: { day: string; motivo: string }[] = [];
  for (const it of items) {
    if (it.kind !== "sem_creche") continue;
    const end = it.endDay ?? it.startDay;
    for (let d = it.startDay; d <= end && out.length < 400; d = addDays(d, 1)) {
      if (d >= from) out.push({ day: d, motivo: it.title });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

export function VagasDaSemana({ today, onChanged }: { today: string; onChanged?: () => void }) {
  const toast = useToast();
  const { can } = useSession();
  const servicos = useServicos();
  const canEdit = can("manageShop");
  const [occ, setOcc] = useState<DayOccupancy[] | null>(null);
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ day: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tentou, setTentou] = useState(false);
  const diaRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    () =>
      Promise.all([capacityApi.occupancy(today, DIAS_MOSTRADOS), calendarApi.list()]).then(
        ([o, l]) => (setOcc(o.slice(0, DIAS_MOSTRADOS)), setItems(l), setError("")),
        (e) => setError(friendly(e)),
      ),
    [today],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const fechados = diasFechados(items, today);
  const semDia = tentou && !form?.day;

  async function fechar() {
    if (!form?.day) {
      setTentou(true);
      diaRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await calendarApi.create({
        kind: "sem_creche",
        startDay: form.day,
        endDay: null,
        title: null,
        description: null,
      });
      toast("Dia fechado.", "ok");
      setForm(null);
      await load();
      onChanged?.();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rv-vagas" aria-labelledby="rv-vagas-t">
      <div className="rv-titulo">
        <h3 id="rv-vagas-t">Vagas por dia</h3>
        <span>Acima do limite, o encaixe só vale com a confirmação do dono ou gerente.</span>
      </div>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {(occ ?? []).some((o) => o.transport.limit === null) && (
        <div className="rv-aviso-van" role="status">
          <Icon name="alert" size={18} />
          <span>Capacidade da van não definida. Sem ela, as reservas com transporte não têm limite de lugares.</span>
          {canEdit && (
            <Link className="btn ghost sm" href="/app/configuracoes/#transporte">
              Definir
            </Link>
          )}
        </div>
      )}
      <ul className="rv-dias">
        {(occ ?? []).map((o) => {
          const l = linhaDoDia(o);
          return (
            <li key={o.day} className="rv-dia">
              <strong>{diaCurto(o.day)}</strong>
              {servicos.creche && (<span className={`rv-rec creche${l.crecheFechada ? " off" : ""}`}>
                <Icon name="paw" size={16} /> {l.creche}
              </span>)}
              {servicos.hotel && (<span className={`rv-rec hotel${l.hotelFechado ? " off" : ""}`}>
                <Icon name="home" size={16} /> {l.hotel}
              </span>)}
              {l.van ? (
                <span className={`rv-rec van${l.vanFechada ? " off" : ""}`}>
                  <Icon name="arrow" size={16} /> {l.van}
                </span>
              ) : (
                <span />
              )}
              {l.vanCheia ? (
                <span className="rv-etiqueta">
                  <Icon name="alert" size={14} /> Van cheia
                </span>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>
      <h3 className="rv-sub">Dias fechados</h3>
      {fechados.length === 0 && <p className="cr-sub">Nenhum dia fechado daqui para a frente.</p>}
      <ul className="rv-fechados">
        {fechados.map((d) => (
          <li key={d.day}>
            <Icon name="alert" size={18} />
            <strong>{diaLongo(d.day)}</strong>
            <span>{d.motivo}</span>
          </li>
        ))}
      </ul>
      {canEdit && (
        <button type="button" className="btn ghost rv-fechar" onClick={() => (setTentou(false), setForm({ day: "" }))}>
          <Icon name="plus" size={16} /> Fechar um dia
        </button>
      )}
      <Drawer
        open={!!form}
        title="Fechar um dia"
        onClose={() => setForm(null)}
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setForm(null)}>
              Cancelar
            </button>
            <ActionButton busy={busy} onClick={() => void fechar()}>
              Fechar o dia
            </ActionButton>
          </>
        }
      >
        {form && (
          <div className="tq-stack">
            <label className="field">
              <span>Dia</span>
              <input ref={diaRef} className="input" type="date" min={today} value={form.day} aria-invalid={semDia ? true : undefined} aria-describedby={semDia ? "rv-dia-msg" : undefined} onChange={(e) => setForm({ ...form, day: e.target.value })} />
              {semDia && <small id="rv-dia-msg" className="error com-icone" role="alert"><Icon name="alert" size={16} />Escolha o dia</small>}
            </label>
            <p className="cr-sub">A creche não recebe reservas nesse dia e o tutor vê o aviso no calendário.</p>
          </div>
        )}
      </Drawer>
    </section>
  );
}

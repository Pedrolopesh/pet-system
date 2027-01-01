"use client";

import type { CalendarItem, DayOccupancy } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { calendarApi, capacityApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useServicos } from "@/lib/servicos";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { FecharDia, reabrirDia } from "./FecharDia";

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

/**
 * Resumo dos dias e dos dias fechados. `semana={false}` esconde a lista dos 6 dias: a tela que já
 * mostra a semana (Agenda de vagas) não repete os mesmos números.
 */
export function VagasDaSemana({
  today,
  onChanged,
  semana = true,
}: {
  today: string;
  onChanged?: () => void;
  semana?: boolean;
}) {
  const toast = useToast();
  const { can } = useSession();
  const servicos = useServicos();
  const canEdit = can("manageShop");
  const [occ, setOcc] = useState<DayOccupancy[] | null>(null);
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [error, setError] = useState("");
  const [fechando, setFechando] = useState(false);
  const [reabrindo, setReabrindo] = useState("");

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
  const fechadoNoCalendario = new Set(fechados.map((d) => d.day));

  async function reabrir(day: string) {
    setReabrindo(day);
    if (await reabrirDia(day, toast)) {
      await load();
      onChanged?.();
    }
    setReabrindo("");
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
      {semana && <ul className="rv-dias">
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
              {fechadoNoCalendario.has(o.day) ? (
                <span className="rv-etiqueta fechado">
                  <Icon name="alert" size={14} /> Dia fechado
                </span>
              ) : l.vanCheia ? (
                <span className="rv-etiqueta">
                  <Icon name="alert" size={14} /> Van cheia
                </span>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>}
      <h3 className="rv-sub">Dias fechados</h3>
      {fechados.length === 0 && <p className="cr-sub">Nenhum dia fechado daqui para a frente.</p>}
      <ul className="rv-fechados">
        {fechados.map((d) => (
          <li key={d.day}>
            <Icon name="alert" size={18} />
            <strong>{diaLongo(d.day)}</strong>
            <span>{d.motivo}</span>
            {canEdit && (
              <button type="button" className="btn ghost sm" disabled={reabrindo === d.day} onClick={() => void reabrir(d.day)}>
                Reabrir
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <button type="button" className="btn ghost rv-fechar" onClick={() => setFechando(true)}>
          <Icon name="plus" size={16} /> Fechar um dia
        </button>
      )}
      <FecharDia
        open={fechando}
        today={today}
        onClose={() => setFechando(false)}
        onDone={() => {
          void load();
          onChanged?.();
        }}
      />
    </section>
  );
}

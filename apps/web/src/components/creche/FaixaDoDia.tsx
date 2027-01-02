"use client";

import { menuAreasOn, type CrechePainel, type Hoje } from "@petsystem/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const livres = (u: { used: number; limit: number | null }) =>
  u.limit === null ? `${u.used}` : `${Math.max(0, u.limit - u.used)} livres`;

/**
 * PET-283: a faixa de números no topo do quadro do Hoje (vagas, van e pendências) e os atalhos que
 * viviam só no antigo Painel. Serviço desligado na creche (hotel, van) não mostra número nem atalho.
 */
export function FaixaDoDia({ data }: { data: Hoje }) {
  const { me } = useSession();
  const toast = useToast();
  const [painel, setPainel] = useState<CrechePainel | null>(null);

  useEffect(() => {
    // Dentro do then, para qualquer falha (até de chamada) virar aviso e nunca derrubar o quadro.
    Promise.resolve()
      .then(() => crecheApi.painel())
      .then((p) => setPainel(p ?? null), (e) => toast(friendly(e), "error"));
    // Carrega uma vez: o aviso de erro não pode refazer a chamada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const areas = me?.shop ? menuAreasOn(me.shop.businessTypes, me.shop.menuOverrides) : null;
  const servicos = data.nextDays[0]?.services ?? (["creche", "hotel", "banho"] as const);
  const temHotel = servicos.includes("hotel");
  // Mesma regra da API: lugares 0 ou vazio significam que a creche não tem van.
  const temVan = !!data.van || (painel?.transport.seats.limit ?? 0) > 0;
  const aniversarios = painel?.birthdays ?? [];
  const tarefas = painel?.tasks ?? [];

  return (
    <div className="faixa-dia">
      <ul className="faixa-numeros" aria-label="Números do dia">
        <li className="faixa-num">
          <small>Creche</small>
          <b>{livres(data.slots)}</b>
          {data.slots.limit !== null && <span>de {data.slots.limit} vagas</span>}
        </li>
        {temHotel && (
          <li className="faixa-num">
            <small>Hotel</small>
            <b>{livres(data.boardingSlots)}</b>
            {data.boardingSlots.limit !== null && <span>de {data.boardingSlots.limit} vagas</span>}
          </li>
        )}
        {temVan && (
          <li className="faixa-num">
            <small>Van</small>
            <b>{data.van ? `${data.van.pets} ${data.van.pets === 1 ? "pet" : "pets"}` : "Não roda"}</b>
            {data.van && data.van.seats !== null && <span>de {data.van.seats} lugares</span>}
          </li>
        )}
        <li className="faixa-num">
          <small>Pendências</small>
          <b>{painel ? tarefas.length : "…"}</b>
          <span>para resolver</span>
        </li>
      </ul>
      <nav className="faixa-atalhos" aria-label="Atalhos do dia">
        {(!areas || areas.avisos) && (
          <Link className="btn ghost" href="/app/avisos/">
            <Icon name="chat" size={18} /> Avisar tutores
          </Link>
        )}
        {(!areas || areas.calendario) && (
          <Link className="btn ghost" href="/app/calendario/">
            <Icon name="calendar" size={18} /> Calendário
          </Link>
        )}
        <Link className="btn ghost" href="/app/clientes/">
          <Icon name="paw" size={18} /> Ficha do pet
        </Link>
        <a className="btn ghost" href="#q-prox">
          <Icon name="clock" size={18} /> Próximos 7 dias
        </a>
      </nav>
      {aniversarios.length > 0 && (
        <p className="faixa-aniversario">
          Hoje: {aniversarios.length} {aniversarios.length === 1 ? "pet faz" : "pets fazem"} aniversário. {aniversarios.join(", ")}.
        </p>
      )}
      {tarefas.length > 0 && (
        <details className="faixa-pendencias">
          <summary>
            Pendências <span className="cr-pill warn">{tarefas.length}</span>
          </summary>
          <ul className="cr-todo">
            {tarefas.map((t) => (
              <li key={t.id}>
                <div>
                  <strong>{t.title}</strong>
                  <p>{t.detail}</p>
                </div>
                <Link href={t.href} className="btn ghost">
                  {t.action}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

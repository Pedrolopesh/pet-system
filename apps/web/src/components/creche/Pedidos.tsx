"use client";

import type { ConfirmationAccess, Queue, QueueItem, RequestView } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { FaixaServico, servicoDoTitulo } from "@/components/CardServico";
import { Skeletons } from "@/components/ui";
import { accountApi, crecheApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};

type Panel = { kind: "mudanca" | "recusar"; item: QueueItem } | null;

export function PedidosCreche() {
  const toast = useToast();
  const [data, setData] = useState<Queue | null>(null);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState("");
  const { can } = useSession();
  const [access, setAccess] = useState<ConfirmationAccess | null>(null);
  useEffect(() => {
    accountApi.confirmation().then(setAccess, (e) => setError(friendly(e)));
  }, []);
  // Enquanto não se sabe, não oferece a ação (a API também recusa).
  const allowed = access?.canConfirm === true;

  const load = useCallback(
    () =>
      crecheApi.pedidos().then(
        (d) => (setData(d), setError("")),
        (e) => setError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function run(id: string, fn: () => Promise<RequestView>, msg: string) {
    setBusy(id);
    try {
      await fn();
      toast(msg, "ok");
      setPanel(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
      await load();
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="cr">
      <PageHeader
        title="Pedidos de reserva"
        subtitle={
          data
            ? `${data.pending.length} ${data.pending.length === 1 ? "pedido pendente" : "pedidos pendentes"}`
            : "Fila de pedidos dos tutores"
        }
      >
        {can("manageShop") && (
          <Link className="btn ghost" href="/app/configuracoes/#regras">
            Regras da creche
          </Link>
        )}
      </PageHeader>
      {access && !access.canConfirm && (
        <div className="cr-alert warn" role="status">
          <div>
            <strong>Você não confirma pedidos nesta creche</strong>
            <p>Para confirmar, mudar ou recusar, chame {access.approvers.join(" ou ")}.</p>
          </div>
        </div>
      )}
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <Skeletons count={3} height={140} />}
      {data && data.pending.length === 0 && (
        <div className="cr-empty-box">
          <strong>Nenhum pedido pendente</strong>
          <p>Quando um tutor enviar um pedido de reserva, ele aparece aqui.</p>
        </div>
      )}
      {data && (
        <div className="cr-grid-2">
          <div className="tq-stack">
            {data.pending.map((it) => (
              <article
                key={it.id}
                className={`cr-card${it.overdue ? " overdue" : ""}${servicoDoTitulo(it.title) ? " cs-pedido" : ""}`}
                {...(servicoDoTitulo(it.title) ? { "data-servico": servicoDoTitulo(it.title)! } : {})}
              >
                {servicoDoTitulo(it.title) && <FaixaServico servico={servicoDoTitulo(it.title)!} />}
                {it.overdue && <span className="cr-pill danger">Fora do prazo de resposta</span>}
                <header>
                  <div>
                    <h3>
                      {it.petName} · {it.title}
                    </h3>
                    <p className="cr-sub">
                      {it.breed || "Sem raça"} · {it.tutorName} · enviado {ago(it.createdAt)}
                    </p>
                  </div>
                  <b>{brl(it.total)}</b>
                </header>
                <ul className="tq-prices">
                  {it.lines.map((l, i) => (
                    <li key={`${l.productId}-${i}`}>
                      <span>{l.label}</span>
                      <b>{brl(l.total)}</b>
                    </li>
                  ))}
                </ul>
                <div className="tq-checks">
                  {it.checks.map((c) => (
                    <span key={c.text} className={`cr-pill ${c.tone}`}>
                      {c.text}
                    </span>
                  ))}
                </div>
                {it.changed.map((t) => (
                  <div key={t} className="cr-alert warn">
                    <div>
                      <strong>O que mudou desde o envio</strong>
                      <p>{t}</p>
                    </div>
                  </div>
                ))}
                {!it.fits && (
                  <div className="cr-alert danger">
                    <div>
                      <strong>Sem vaga nos dias pedidos</strong>
                      <p>
                        {it.canOverbook
                          ? "Dono e gerente podem encaixar acima do limite, dentro do teto da creche."
                          : "Recuse ou proponha outras datas."}
                      </p>
                    </div>
                  </div>
                )}
                {allowed && <div className="tq-actions">
                  <ActionButton
                    busy={busy === it.id}
                    disabled={!it.fits || it.vanIdaFull || it.vanVoltaFull || it.noVanDay}
                    onClick={() =>
                      void run(it.id, () => crecheApi.confirmarPedido(it.id), "Pedido confirmado e reserva criada.")
                    }
                  >
                    Confirmar como pedido
                  </ActionButton>
                  <button type="button" className="btn ghost" onClick={() => setPanel({ kind: "mudanca", item: it })}>
                    Confirmar com mudança
                  </button>
                  {!it.fits && it.canOverbook && (
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={busy === it.id}
                      onClick={() =>
                        void run(
                          it.id,
                          () => crecheApi.confirmarPedido(it.id, true),
                          "Pedido encaixado acima do limite.",
                        )
                      }
                    >
                      Encaixar
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn ghost danger-text"
                    onClick={() => setPanel({ kind: "recusar", item: it })}
                  >
                    Recusar
                  </button>
                </div>}
              </article>
            ))}
          </div>
          <aside className="tq-stack">
            <section className="cr-card">
              <h3>Regras em vigor</h3>
              <ul className="tq-prices">
                <li>
                  <span>Vagas de creche por dia</span>
                  <b>{data.rules.daycareSlots}</b>
                </li>
                <li>
                  <span>Vagas de hotel por noite</span>
                  <b>{data.rules.boardingSlots}</b>
                </li>
                <li>
                  <span>Lugares na van</span>
                  <b>{data.rules.vanSeats}</b>
                </li>
                <li>
                  <span>Teto de encaixe</span>
                  <b>{data.rules.overbookPercent}%</b>
                </li>
              </ul>
            </section>
            {data.waitingTutor.length > 0 && (
              <section className="cr-card">
                <h3>Aguardando o tutor</h3>
                <ul className="tq-prices">
                  {data.waitingTutor.map((r) => (
                    <li key={r.id}>
                      <span>
                        {r.petName} · {r.title}
                      </span>
                      <b>{brl(r.proposal?.total ?? r.total)}</b>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {data.recent.length > 0 && (
              <section className="cr-card">
                <h3>Respondidos recentemente</h3>
                <ul className="tq-prices">
                  {data.recent.map((r) => (
                    <li key={r.id}>
                      <span>
                        {r.petName} · {r.title}
                      </span>
                      <i className={`cr-pill ${r.status === "confirmada" ? "ok" : "danger"}`}>
                        {r.status === "confirmada" ? "Confirmado" : "Recusado"}
                      </i>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}
      <MudancaDrawer
        panel={panel?.kind === "mudanca" ? panel.item : null}
        busy={busy}
        onClose={() => setPanel(null)}
        onSend={(it, body) => void run(it.id, () => crecheApi.mudarPedido(it.id, body), "Mudança enviada ao tutor.")}
      />
      <RecusarDrawer
        item={panel?.kind === "recusar" ? panel.item : null}
        busy={busy}
        onClose={() => setPanel(null)}
        onSend={(it, reason) => void run(it.id, () => crecheApi.recusarPedido(it.id, reason), "Pedido recusado.")}
      />
    </div>
  );
}

function MudancaDrawer({
  panel: item,
  busy,
  onClose,
  onSend,
}: {
  panel: QueueItem | null;
  busy: string;
  onClose: () => void;
  onSend: (
    it: QueueItem,
    body: { removeLegs: ("ida" | "volta")[]; newStartDay?: string; newEndDay?: string; message: string },
  ) => void;
}) {
  return <MudancaBody key={item?.id ?? "x"} item={item} busy={busy} onClose={onClose} onSend={onSend} />;
}

function MudancaBody({
  item,
  busy,
  onClose,
  onSend,
}: {
  item: QueueItem | null;
  busy: string;
  onClose: () => void;
  onSend: (
    it: QueueItem,
    body: { removeLegs: ("ida" | "volta")[]; newStartDay?: string; newEndDay?: string; message: string },
  ) => void;
}) {
  const hasIda = !!item?.lines.some((l) => l.kind === "transporte_ida");
  const hasVolta = !!item?.lines.some((l) => l.kind === "transporte_volta");
  const [legs, setLegs] = useState<("ida" | "volta")[]>(item?.vanIdaFull ? ["ida"] : []);
  const [start, setStart] = useState(item?.startDay ?? "");
  const [end, setEnd] = useState(item?.endDay ?? "");
  const [message, setMessage] = useState("");
  const hotel = item?.kind === "hotel";
  const toggle = (leg: "ida" | "volta") => setLegs((l) => (l.includes(leg) ? l.filter((x) => x !== leg) : [...l, leg]));
  return (
    <Drawer
      open={!!item}
      title="Confirmar com mudança"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          {item && (
            <ActionButton
              busy={busy === item.id}
              onClick={() =>
                onSend(item, {
                  removeLegs: legs,
                  ...(start !== item.startDay ? { newStartDay: start } : {}),
                  ...(hotel && end !== item.endDay ? { newEndDay: end } : {}),
                  message,
                })
              }
            >
              Enviar ao tutor
            </ActionButton>
          )}
        </>
      }
    >
      {item && (
        <div className="tq-stack">
          <p className="cr-sub">
            {item.petName} · {item.title}. O tutor vê o novo total e decide; a vaga só é garantida quando ele aceitar.
          </p>
          {(hasIda || hasVolta) && (
            <fieldset className="tq-stack">
              <legend>
                <strong>Transporte</strong>
              </legend>
              {hasIda && (
                <label className="tq-svc">
                  <input type="checkbox" checked={legs.includes("ida")} onChange={() => toggle("ida")} />
                  <span>
                    <strong>Tirar o transporte da ida</strong>
                    {item.vanIdaFull && <small>A van da ida está cheia</small>}
                  </span>
                </label>
              )}
              {hasVolta && (
                <label className="tq-svc">
                  <input type="checkbox" checked={legs.includes("volta")} onChange={() => toggle("volta")} />
                  <span>
                    <strong>Tirar o transporte da volta</strong>
                    {item.vanVoltaFull && <small>A van da volta está cheia</small>}
                  </span>
                </label>
              )}
            </fieldset>
          )}
          <div className="cr-two">
            <label className="field">
              <span>{hotel ? "Entrada" : "Primeiro dia"}</span>
              <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            {hotel && (
              <label className="field">
                <span>Saída</span>
                <input className="input" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            )}
          </div>
          <label className="field">
            <span>Mensagem ao tutor (opcional)</span>
            <textarea
              className="input"
              maxLength={300}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
        </div>
      )}
    </Drawer>
  );
}

function RecusarDrawer({
  item,
  busy,
  onClose,
  onSend,
}: {
  item: QueueItem | null;
  busy: string;
  onClose: () => void;
  onSend: (it: QueueItem, reason: string) => void;
}) {
  return <RecusarBody key={item?.id ?? "x"} item={item} busy={busy} onClose={onClose} onSend={onSend} />;
}

function RecusarBody({
  item,
  busy,
  onClose,
  onSend,
}: {
  item: QueueItem | null;
  busy: string;
  onClose: () => void;
  onSend: (it: QueueItem, reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Drawer
      open={!!item}
      title="Recusar pedido"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          {item && (
            <ActionButton busy={busy === item.id} onClick={() => onSend(item, reason)}>
              Recusar pedido
            </ActionButton>
          )}
        </>
      }
    >
      {item && (
        <div className="tq-stack">
          <p className="cr-sub">
            {item.petName} · {item.title}. O tutor vê o motivo em Minhas reservas.
          </p>
          <label className="field">
            <span>Motivo</span>
            <textarea
              className="input"
              maxLength={300}
              rows={4}
              placeholder="Ex.: sem vaga nessa semana"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="cr-sub">
            {dm(item.startDay)} a {dm(item.endDay)}
          </p>
        </div>
      )}
    </Drawer>
  );
}

"use client";

import type { ConfirmationAccess, Queue, QueueItem, RequestView } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { FaixaServico, servicoDoTitulo } from "@/components/CardServico";
import { PetPortrait } from "@/components/design";
import { Icon } from "@/components/Icon";
import { Skeletons } from "@/components/ui";
import { accountApi, crecheApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useServicos } from "@/lib/servicos";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";
import { Pagamentos } from "./Pagamentos";

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** Hora e dia da creche (Brasília), não os do aparelho: `data.today` vem da API nesse fuso. */
const TZ = "America/Sao_Paulo";
const hora = (iso: string) => {
  const p = new Intl.DateTimeFormat("pt-BR", { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: TZ }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${Number(v("hour"))}h${v("minute")}`;
};
const diaLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};

type Panel = { kind: "mudanca" | "recusar"; item: QueueItem } | null;

/** Pedido que o botão "Confirmar os N pedidos" pode confirmar de uma vez: cabe e a van não está cheia. */
export const confirmavel = (it: QueueItem) => it.fits && !it.vanIdaFull && !it.vanVoltaFull && !it.noVanDay;

const GRUPOS: { servico: "creche" | "hotel" | "banho"; rotulo: string }[] = [
  { servico: "creche", rotulo: "Creche" },
  { servico: "hotel", rotulo: "Hotel" },
  { servico: "banho", rotulo: "Só banho" },
];

/** `fila`: só a fila compacta do desenho de computador (ESTILO-A2 05), sem cabeçalho nem a lista completa. */
export function PedidosCreche({ fila = false }: { fila?: boolean }) {
  const toast = useToast();
  const [data, setData] = useState<Queue | null>(null);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState("");
  const { can } = useSession();
  // PET-275: o atendente vende, mas não vê preço, total nem desconto (a API também não manda).
  const verValores = can("manageShop");
  const podeEncaixar = can("overbook");
  const servicos = useServicos();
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
      {!fila && <PageHeader
        title="Pedidos de reserva"
        subtitle={
          data
            ? data.pending.length === 0
              ? "Nenhum pedido pendente"
              : `${data.pending.length} ${data.pending.length === 1 ? "pedido pendente" : "pedidos pendentes"} · a vaga e a van são revalidadas só quando você confirma`
            : "Fila de pedidos dos tutores"
        }
      >
        {can("manageShop") && (
          <Link className="btn ghost" href="/app/configuracoes/#regras">
            Regras da creche
          </Link>
        )}
      </PageHeader>}
      {access && !access.canConfirm && (
        <div className="cr-alert warn" role="status">
          <div>
            <strong>Você não confirma pedidos nesta creche</strong>
            <p>Para confirmar, mudar ou recusar, chame {access.approvers.join(" ou ")}.</p>
          </div>
        </div>
      )}
      {error && (
        <div className="cr-error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn ghost" onClick={() => void load()}>
            Tentar de novo
          </button>
        </div>
      )}
      {!data && !error && <Skeletons count={3} height={140} />}
      {data && fila && (
        <FilaPedidos
          pending={data.pending}
          waitingTutor={data.waitingTutor}
          allowed={allowed}
          verValores={verValores}
          podeEncaixar={podeEncaixar}
          now={data.now}
          recent={data.recent}
          today={data.today}
          busy={busy}
          onConfirm={(it) => void run(it.id, () => crecheApi.confirmarPedido(it.id), "Pedido confirmado e reserva criada.")}
          onMudar={(it) => setPanel({ kind: "mudanca", item: it })}
          onRecusar={(it) => setPanel({ kind: "recusar", item: it })}
          onEncaixar={(it) =>
            void run(it.id, () => crecheApi.confirmarPedido(it.id, true), "Pedido encaixado acima do limite.")
          }
          onConfirmAll={async (items) => {
            setBusy("todos");
            let ok = 0;
            try {
              for (const it of items) {
                await crecheApi.confirmarPedido(it.id);
                ok++;
              }
              toast(ok === 1 ? "Pedido confirmado e reserva criada." : `${ok} pedidos confirmados.`, "ok");
            } catch (e) {
              toast(friendly(e), "error");
            } finally {
              setBusy("");
              await load();
            }
          }}
        />
      )}
      {data && !fila && data.pending.length === 0 && <FilaEmDia recent={data.recent} today={data.today} />}
      {data && !fila && (
        <div className="cr-grid-2">
          <div className="tq-stack">
            {data.pending.map((it) => {
              const servico = servicoDoTitulo(it.title);
              const quando =
                it.kind === "hotel"
                  ? `${dm(it.startDay)} a ${dm(it.endDay)}`
                  : it.startDay === it.endDay
                    ? dm(it.startDay)
                    : `${dm(it.startDay)} a ${dm(it.endDay)}`;
              const duracao =
                it.kind === "hotel"
                  ? `${Math.max(1, Math.round((new Date(`${it.endDay}T12:00:00Z`).getTime() - new Date(`${it.startDay}T12:00:00Z`).getTime()) / 86_400_000))} ${Math.round((new Date(`${it.endDay}T12:00:00Z`).getTime() - new Date(`${it.startDay}T12:00:00Z`).getTime()) / 86_400_000) === 1 ? "noite" : "noites"}`
                  : it.lines.length > 1
                    ? `${it.lines.length} itens`
                    : "";
              return (
              <article
                key={it.id}
                className={`cr-card${it.overdue ? " overdue" : ""}${servico ? " cs-pedido" : ""}`}
                {...(servico ? { "data-servico": servico } : {})}
              >
                {servico && (
                  <FaixaServico servico={servico} titulo={servico === "hotel" ? "Hotel" : servico === "banho" ? "Banho" : "Creche"}>
                    <span className="cs-pedido-quando">{ago(it.createdAt)}</span>
                  </FaixaServico>
                )}
                <header className="cs-pedido-topo">
                  <div className="cs-pedido-who">
                    <strong>{it.petName}</strong>
                    <small>{it.tutorName}</small>
                  </div>
                  {servico && (
                    <PetPortrait name={it.petName} id={it.petId} breed={it.breed} {...(it.species ? { species: it.species } : {})} size={48} />
                  )}
                </header>
                <div className="cs-pedido-miolo">
                  <div className="cs-pedido-quando-linha">
                    <span>{quando}</span>
                    {duracao && <small>{duracao}</small>}
                  </div>
                  <ul className="tq-prices">
                    {it.lines.map((l, i) => (
                      <li key={`${l.productId}-${i}`}>
                        <span>{l.label}</span>
                        {verValores && <b>{brl(l.total)}</b>}
                      </li>
                    ))}
                  </ul>
                  {verValores && (
                    <div className="tq-total">
                      <span>Total</span>
                      <b>{brl(it.total)}</b>
                    </div>
                  )}
                </div>
                <div className="tq-checks">
                  {it.overdue && (
                    <span className="cr-pill danger">
                      <Icon name="clock" size={14} /> Fora do prazo de resposta
                    </span>
                  )}
                  {it.checks.map((c) => (
                    <span key={c.text} className={`cr-pill ${c.tone === "ok" ? "ok" : c.tone === "danger" ? "danger" : "warn"}`}>
                      <Icon name={c.tone === "ok" ? "check" : c.tone === "danger" ? "close" : "alert"} size={14} />
                      {c.text}
                    </span>
                  ))}
                </div>
                <AvisoMudou it={it} />
                {!it.fits && (
                  <p className="cs-pedido-sem-vaga">
                    <Icon name="close" size={14} /> Sem vaga nos dias pedidos
                  </p>
                )}
                <p className="cs-pedido-revalidada">
                  <Icon name="check" size={14} /> Vaga revalidada agora, às {hora(data.now)}.
                </p>
                {allowed ? (
                  <div className="tq-actions">
                    {it.fits ? (
                      <ActionButton
                        busy={busy === it.id}
                        disabled={it.vanIdaFull || it.vanVoltaFull || it.noVanDay}
                        onClick={() =>
                          void run(it.id, () => crecheApi.confirmarPedido(it.id), "Pedido confirmado e reserva criada.")
                        }
                      >
                        Confirmar pedido
                      </ActionButton>
                    ) : (
                      <ActionButton busy={busy === it.id} onClick={() => setPanel({ kind: "mudanca", item: it })}>
                        Propor outra data
                      </ActionButton>
                    )}
                    <div className="tq-actions-sec">
                      {it.fits && (
                        <button type="button" className="btn ghost" onClick={() => setPanel({ kind: "mudanca", item: it })}>
                          Mudar
                        </button>
                      )}
                      {!it.fits && (
                        <button
                          type="button"
                          className="btn ghost"
                          disabled={busy === it.id || !it.canOverbook || !podeEncaixar}
                          onClick={() =>
                            void run(
                              it.id,
                              () => crecheApi.confirmarPedido(it.id, true),
                              "Pedido encaixado acima do limite.",
                            )
                          }
                        >
                          {podeEncaixar ? (it.canOverbook ? "Encaixar" : "Encaixar acima do limite") : "Encaixar (só dono e gerente)"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn ghost danger-text"
                        onClick={() => setPanel({ kind: "recusar", item: it })}
                      >
                        Recusar
                      </button>
                    </div>
                  </div>
                ) : (
                  access && (
                    <p className="cs-pedido-sem-permissao">
                      Para confirmar, chame {access.approvers.join(" ou ")}.
                    </p>
                  )
                )}
                <AvisoLimite it={it} podeEncaixar={podeEncaixar} />
                {allowed && panel?.kind === "recusar" && panel.item.id === it.id && (
                  <RecusarForm
                    item={it}
                    busy={busy}
                    onClose={() => setPanel(null)}
                    onSend={(x, reason) => void run(x.id, () => crecheApi.recusarPedido(x.id, reason), "Pedido recusado.")}
                  />
                )}
              </article>
              );
            })}
          </div>
          <aside className="tq-stack">
            <section className="cr-card">
              <h3>Regras em vigor</h3>
              <ul className="tq-prices">
                {servicos.creche && (<li>
                  <span>Vagas de creche por dia</span>
                  <b>{data.rules.daycareSlots}</b>
                </li>)}
                {servicos.hotel && (<li>
                  <span>Vagas de hotel por noite</span>
                  <b>{data.rules.boardingSlots}</b>
                </li>)}
                <li>
                  <span>Lugares na van</span>
                  <b>{data.rules.vanSeats}</b>
                </li>
                <li>
                  <span>Teto de encaixe</span>
                  <b>{data.rules.overbookPercent}%</b>
                </li>
              </ul>
              {!can("manageShop") && <p className="cr-sub">Só o dono e o gerente mudam o limite de encaixes.</p>}
            </section>
            {verValores && <Pagamentos items={data.payments ?? []} today={data.today} onSaved={load} />}
            {data.waitingTutor.length > 0 && (
              <section className="cr-card">
                <h3>Aguardando o tutor</h3>
                <ul className="tq-prices">
                  {data.waitingTutor.map((r) => (
                    <li key={r.id}>
                      <span>
                        {r.petName} · {r.title}
                      </span>
                      {verValores && <b>{brl(r.proposal?.total ?? r.total)}</b>}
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
      {data && fila && verValores && <Pagamentos items={data.payments ?? []} today={data.today} onSaved={load} />}
      <MudancaDrawer
        panel={panel?.kind === "mudanca" ? panel.item : null}
        busy={busy}
        onClose={() => setPanel(null)}
        onSend={(it, body) => void run(it.id, () => crecheApi.mudarPedido(it.id, body), "Mudança enviada ao tutor.")}
      />
      <RecusarDrawer
        item={fila && panel?.kind === "recusar" ? panel.item : null}
        busy={busy}
        onClose={() => setPanel(null)}
        onSend={(it, reason) => void run(it.id, () => crecheApi.recusarPedido(it.id, reason), "Pedido recusado.")}
      />
    </div>
  );
}

function FilaPedidos({
  pending,
  waitingTutor,
  allowed,
  verValores,
  podeEncaixar,
  now,
  recent,
  today,
  busy,
  onConfirm,
  onMudar,
  onRecusar,
  onEncaixar,
  onConfirmAll,
}: {
  verValores: boolean;
  podeEncaixar: boolean;
  now: string;
  recent: RequestView[];
  today: string;
  pending: QueueItem[];
  waitingTutor: RequestView[];
  allowed: boolean;
  busy: string;
  onEncaixar: (it: QueueItem) => void;
  onConfirm: (it: QueueItem) => void;
  onMudar: (it: QueueItem) => void;
  onRecusar: (it: QueueItem) => void;
  onConfirmAll: (items: QueueItem[]) => void;
}) {
  const ready = pending.filter(confirmavel);
  const grupos = [
    ...GRUPOS.map((g) => ({ ...g, itens: pending.filter((it) => servicoDoTitulo(it.title) === g.servico) })),
    { servico: "outro" as const, rotulo: "Outros", itens: pending.filter((it) => !servicoDoTitulo(it.title)) },
  ].filter((g) => g.itens.length > 0);
  return (
    <section className="rv-fila" aria-labelledby="rv-fila-t">
      <div className="rv-titulo">
        <h3 id="rv-fila-t">Pedidos para confirmar</h3>
        <b className="rv-conta">{pending.length}</b>
        <span>Um por um ou todos de uma vez.</span>
      </div>
      {pending.length === 0 && <FilaEmDia recent={recent} today={today} />}
      {grupos.map((g) => (
        <div key={g.servico} className="rv-grupo" data-servico={g.servico}>
          <h4 className="rv-grupo-rotulo">
            {g.rotulo} · {g.itens.length}
          </h4>
          {g.itens.map((it) => {
            const dias = it.startDay === it.endDay ? dm(it.startDay) : `${dm(it.startDay)} a ${dm(it.endDay)}`;
            return (
              <article key={it.id} className={`rv-pedido${it.overdue ? " overdue" : ""}`}>
                <div className="rv-pedido-linha">
                  <div className="rv-pedido-quem">
                    <strong>{it.petName}</strong>
                    <small className="rv-pedido-info">
                      {dias} · {it.title.split(",")[0]}
                      {!it.fits && " · sem vaga"}
                    </small>
                  </div>
                  {allowed &&
                    (it.fits ? (
                      <ActionButton
                        busy={busy === it.id}
                        disabled={!confirmavel(it) || busy === "todos"}
                        onClick={() => onConfirm(it)}
                      >
                        Confirmar
                      </ActionButton>
                    ) : (
                      <ActionButton busy={busy === it.id} onClick={() => onMudar(it)}>
                        Propor outra data
                      </ActionButton>
                    ))}
                  <PetPortrait name={it.petName} id={it.petId} breed={it.breed} {...(it.species ? { species: it.species } : {})} size={48} />
                </div>
                <p className="rv-pedido-tutor">Tutor: {it.tutorName}</p>
                <ul className="tq-prices">
                  {it.lines.map((l, i) => (
                    <li key={`${l.productId}-${i}`}>
                      <span>{l.label}</span>
                      {verValores && <b>{brl(l.total)}</b>}
                    </li>
                  ))}
                </ul>
                {verValores && (
                  <div className="tq-total">
                    <span>Total</span>
                    <b>{brl(it.total)}</b>
                  </div>
                )}
                {it.freeSlots !== null && it.slotLimit !== null && (
                  <p className="rv-pedido-vagas">
                    Vagas livres: {it.freeSlots} de {it.slotLimit} (teto de encaixe)
                  </p>
                )}
                <AvisoMudou it={it} />
                <p className="cs-pedido-revalidada">
                  <Icon name="check" size={14} /> Vaga revalidada agora, às {hora(now)}.
                </p>
                {allowed && (
                  <div className="rv-pedido-mais">
                    <button type="button" className="btn ghost sm" onClick={() => onMudar(it)}>
                      Mudar
                    </button>
                    {!it.fits && (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busy === it.id || !it.canOverbook || !podeEncaixar}
                        onClick={() => onEncaixar(it)}
                      >
                        {podeEncaixar ? (it.canOverbook ? "Encaixar" : "Encaixar acima do limite") : "Encaixar (só dono e gerente)"}
                      </button>
                    )}
                    <button type="button" className="btn ghost sm danger-text" onClick={() => onRecusar(it)}>
                      Recusar
                    </button>
                  </div>
                )}
                <AvisoLimite it={it} podeEncaixar={podeEncaixar} />
              </article>
            );
          })}
        </div>
      ))}
      {allowed && pending.length > 0 && (
        <ActionButton busy={busy === "todos"} disabled={ready.length === 0} onClick={() => onConfirmAll(ready)}>
          Confirmar {ready.length === 1 ? "o pedido" : `os ${ready.length} pedidos`}
        </ActionButton>
      )}
      {waitingTutor.length > 0 && (
        <section className="cr-card" aria-labelledby="rv-aguardando-t">
          <h3 id="rv-aguardando-t">Aguardando o tutor</h3>
          <ul className="tq-prices">
            {waitingTutor.map((r) => (
              <li key={r.id}>
                <span>
                  {r.petName} · {r.title}
                </span>
                {verValores && <b>{brl(r.proposal?.total ?? r.total)}</b>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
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
    body: { removeLegs: ("ida" | "volta")[]; newStartDay?: string; newEndDay?: string; half?: boolean; message: string },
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
    body: { removeLegs: ("ida" | "volta")[]; newStartDay?: string; newEndDay?: string; half?: boolean; message: string },
  ) => void;
}) {
  const hasIda = !!item?.lines.some((l) => l.kind === "transporte_ida");
  const hasVolta = !!item?.lines.some((l) => l.kind === "transporte_volta");
  const originalHalf = !!item?.lines.some((l) => l.kind === "meia");
  const [legs, setLegs] = useState<("ida" | "volta")[]>(item?.vanIdaFull ? ["ida"] : []);
  const [start, setStart] = useState(item?.startDay ?? "");
  const [end, setEnd] = useState(item?.endDay ?? "");
  const [half, setHalf] = useState(originalHalf);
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
                  ...(!hotel && half !== originalHalf ? { half } : {}),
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
          {!hotel && (
            <fieldset className="tq-stack">
              <legend>
                <strong>Serviço</strong>
              </legend>
              <label className={`tq-svc${!half ? " on" : ""}`}>
                <input type="radio" name="servico-mudanca" checked={!half} onChange={() => setHalf(false)} />
                <span>
                  <strong>Diária inteira</strong>
                  <small>Entrada 8h, saída 18h</small>
                </span>
              </label>
              <label className={`tq-svc${half ? " on" : ""}`}>
                <input type="radio" name="servico-mudanca" checked={half} onChange={() => setHalf(true)} />
                <span>
                  <strong>Meia diária</strong>
                  <small>5 horas, no dia marcado</small>
                </span>
              </label>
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

/** Recusa no próprio cartão (tela 13 do PET-33): o motivo é obrigatório e o tutor o lê. */
function RecusarForm({
  item,
  busy,
  onClose,
  onSend,
}: {
  item: QueueItem;
  busy: string;
  onClose: () => void;
  onSend: (it: QueueItem, reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [erro, setErro] = useState(false);
  return (
    <div className="cr-alert danger cr-recusar" role="group" aria-label={`Recusar o pedido de ${item.petName}`}>
      <div className="tq-stack">
        <strong>Recusar o pedido de {item.petName}</strong>
        <label className="field">
          <span>Motivo para o tutor (ele vê no app)</span>
          <input
            className="input"
            maxLength={300}
            placeholder="Ex.: sem vaga nessa semana"
            value={reason}
            onChange={(e) => (setReason(e.target.value), setErro(false))}
          />
        </label>
        {erro ? (
          <p className="cr-error" role="alert">
            Escreva o motivo da recusa: o tutor vai ler. Ex.: “Sem vaga nesses dias”.
          </p>
        ) : (
          <small>{item.tutorName} vê este texto no cartão do pedido, em Minhas reservas.</small>
        )}
        <div className="tq-actions-sec">
          <ActionButton
            busy={busy === item.id}
            onClick={() => (reason.trim() ? onSend(item, reason.trim()) : setErro(true))}
          >
            Recusar e avisar
          </ActionButton>
          <button type="button" className="btn ghost" onClick={onClose}>
            Voltar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Tela 13: o que mudou na vaga ou na van desde o envio. */
function AvisoMudou({ it }: { it: QueueItem }) {
  if (it.changed.length === 0) return null;
  return (
    <div className="cr-alert warn com-icone" role="status">
      <Icon name="alert" size={16} />
      <div>
        <strong>A vaga mudou desde o pedido, revise antes de confirmar</strong>
        <ul className="cr-alert-lista">
          {it.changed.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Tela 25: limite de encaixes atingido. */
function AvisoLimite({ it, podeEncaixar }: { it: QueueItem; podeEncaixar: boolean }) {
  if (it.fits || it.canOverbook) return null;
  return (
    <div className="cr-alert danger com-icone" role="alert">
      <Icon name="close" size={16} />
      <div>
        <strong>Limite de encaixes do dia atingido</strong>
        <p>
          {podeEncaixar
            ? "Só dá para recusar ou propor outra data. O limite se muda em Regras da creche."
            : "Só dá para recusar ou propor outra data. Só o dono e o gerente mudam o limite."}
        </p>
      </div>
    </div>
  );
}

/** Tela 14 do PET-33: fila vazia, com o que já foi respondido hoje. */
function FilaEmDia({ recent, today }: { recent: RequestView[]; today: string }) {
  const hoje = recent.filter((r) => r.answeredAt && diaLocal(r.answeredAt) === today);
  return (
    <>
      <section className="cr-card cr-em-dia" aria-labelledby="fila-em-dia-t">
        <span className="cr-em-dia-icone" aria-hidden>
          <Icon name="check" size={24} />
        </span>
        <h3 id="fila-em-dia-t">Fila em dia</h3>
        <p className="cr-sub">Quando um tutor enviar um pedido de reserva, ele aparece aqui e você recebe um aviso no app.</p>
        <Link className="btn ghost" href="/app/reservas/">
          Ver reservas confirmadas
        </Link>
      </section>
      {hoje.length > 0 && (
        <section className="cr-card" aria-labelledby="respondidos-hoje-t">
          <h3 id="respondidos-hoje-t">Respondidos hoje</h3>
          <ul className="tq-prices">
            {hoje.map((r) => (
              <li key={r.id}>
                <span>
                  {r.petName} · {r.status === "confirmada" ? "confirmado" : `recusado${r.refuseReason ? `, “${r.refuseReason}”` : ""}`}
                </span>
                <b>{hora(r.answeredAt!)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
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
  const [erro, setErro] = useState(false);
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
            <ActionButton busy={busy === item.id} onClick={() => (reason.trim() ? onSend(item, reason.trim()) : setErro(true))}>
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
              onChange={(e) => (setReason(e.target.value), setErro(false))}
            />
          </label>
          {erro && (
            <p className="cr-error" role="alert">
              Escreva o motivo da recusa: o tutor vai ler. Ex.: “Sem vaga nesses dias”.
            </p>
          )}
          <p className="cr-sub">
            {dm(item.startDay)} a {dm(item.endDay)}
          </p>
        </div>
      )}
    </Drawer>
  );
}

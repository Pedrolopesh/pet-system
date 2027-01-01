"use client";

import {
  brl,
  type PublicShop,
  type Quote,
  type QuoteInput,
  type QuoteOptions,
  type RequestView,
  type TutorMe,
  weekPlanText,
} from "@petsystem/contracts";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { PetPortrait, ServiceIcon, type ServiceKind } from "@/components/design";
import { EmptyState, Skeletons } from "@/components/ui";
import { lojaLink, useLoja } from "@/lib/loja";
import { hasCreche } from "@/lib/theme";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { publicApi, requestsApi, tutorApi, tutorToken } from "@/lib/tutor";
import { PortalFrame } from "./PortalFrame";

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** Data completa: enquanto a pessoa digita, o campo entrega vazio ou um ano pela metade. */
const isDay = (day: string | undefined): day is string =>
  !!day && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T12:00:00Z`));
const wd = (day: string) =>
  isDay(day) ? `${WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]} ${day.slice(8, 10)}/${day.slice(5, 7)}` : "";
const wdFull = (day: string) => `${wd(day)}/${day.slice(0, 4)}`;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** "Sex 25": dia da semana curto e dia do mês, como nos botões do desenho. */
export const diaCurto = (day: string) =>
  isDay(day) ? `${WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]!.replace(/^./, (c) => c.toUpperCase())} ${day.slice(8, 10)}` : "";
const today = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) =>
  isDay(day) ? new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10) : "";

/** Os dias sem van de cada trecho: na creche, todos os dias pedidos; no hotel, entrada (ida) e saída (volta). */
function vanOff(f: QuoteInput, noVanDays: string[]) {
  const days = [...new Set([f.startDay, ...(f.days ?? [])])].filter(isDay).sort();
  const off = (list: (string | undefined)[]) => list.filter((d): d is string => !!d && noVanDays.includes(d));
  return {
    ida: off(f.kind === "hotel" ? [f.startDay] : days),
    volta: off(f.kind === "hotel" ? [f.endDay] : days),
  };
}

/** O pedido como vai para a API: sem data pela metade e sem transporte em dia sem van. */
function toRequest(f: QuoteInput, noVanDays: string[]): QuoteInput {
  const off = vanOff(f, noVanDays);
  return {
    ...f,
    days: (f.days ?? []).filter(isDay),
    ida: f.ida && !off.ida.length,
    volta: f.volta && !off.volta.length,
  };
}

/** Data completa e anterior a hoje (o ano pela metade, como 0002, não conta). */
const isPast = (day: string) => isDay(day) && day >= "2000" && day < today();

/** Só dá para orçar com as datas completas e de hoje em diante. */
function datesReady(f: QuoteInput): boolean {
  if (!isDay(f.startDay) || f.startDay < today()) return false;
  return f.kind !== "hotel" || (isDay(f.endDay) && f.endDay > f.startDay);
}

type View = "orcamento" | "revisar" | "enviado" | "minhas";

export function TutorReservas() {
  const loja = useLoja();
  const slug = loja.slug;
  const toast = useToast();
  const [shop, setShop] = useState<PublicShop | null>(null);
  const [me, setMe] = useState<TutorMe | null>(null);
  const [options, setOptions] = useState<QuoteOptions | null>(null);
  const [view, setView] = useState<View>(useSearchParams().get("v") === "minhas" ? "minhas" : "orcamento");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    publicApi.shop(slug).then(setShop, (e) => setError(friendly(e)));
    if (!tutorToken.get(slug)) return;
    tutorApi.me(slug).then(setMe, () => undefined);
    requestsApi.options(slug).then(setOptions, (e) => setError(friendly(e)));
  }, [slug]);

  const [form, setForm] = useState<QuoteInput | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [sent, setSent] = useState<RequestView | null>(null);
  const [busy, setBusy] = useState(false);

  // Primeiro pet escolhido por padrão.
  const initial = useMemo<QuoteInput | null>(() => {
    const pet = options?.pets[0];
    return pet
      ? {
          petId: pet.id,
          kind: "hotel",
          startDay: addDays(today(), 7),
          endDay: addDays(today(), 14),
          days: [],
          half: false,
          extras: [],
          transportId: null,
          ida: false,
          volta: false,
        }
      : null;
  }, [options]);
  const f = form ?? initial;
  const request = useMemo(() => (f ? toRequest(f, options?.noVanDays ?? []) : null), [f, options]);
  const ready = !!f && datesReady(f);
  // Com a data incompleta o orçamento anterior não vale mais.
  const shownQuote = ready ? quote : null;

  useEffect(() => {
    if (!request || !ready || !slug) return;
    const t = setTimeout(() => {
      requestsApi.quote(slug, request).then(
        (q) => (setQuote(q), setError("")),
        (e) => (setQuote(null), setError(friendly(e))),
      );
    }, 300);
    return () => clearTimeout(t);
  }, [request, ready, slug]);

  // Mudou o pedido, o aceite da diária avulsa precisa ser dado de novo.
  const set = (patch: Partial<QuoteInput>) => f && setForm({ ...f, single: false, ...patch });
  const shopName = shop?.name ?? "";
  // Creche sem serviço de creche nem de hospedagem não recebe pedido online: avisa em vez de abrir o formulário.
  const semServico = !!options && !options.daycare && !options.half && !options.hotel;

  async function submit() {
    if (!request || busy) return;
    setBusy(true);
    try {
      setSent(await requestsApi.send(slug, request));
      setView("enviado");
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  if (loja.invalido) return <PortalFrame slug=""><EmptyState icon="search" title="Endereço não encontrado" text="Confira o link com a sua creche." /></PortalFrame>;
  if (!slug) return <p className="cr-error">Abra o portal pela página da sua creche.</p>;
  if (!shop && error)
    return (
      <PortalFrame slug={slug}>
        <EmptyState icon="calendar" title="Reservas indisponíveis" text={error} />
      </PortalFrame>
    );
  if (!shop)
    return (
      <PortalFrame slug={slug}>
        <Skeletons count={3} height={120} />
      </PortalFrame>
    );
  if (!tutorToken.get(slug) || (!me && !error && !options))
    return (
      <PortalFrame slug={slug} shop={shop}>
        <div className="tutor-entry">
          <h1>Entre para pedir uma reserva</h1>
          <p className="muted">Faça login na sua área para montar o orçamento.</p>
          <Link className="btn" href={lojaLink(loja, "portal")}>
            Entrar na minha área
          </Link>
        </div>
      </PortalFrame>
    );

  return (
    <PortalFrame slug={slug} shop={shop} tutorName={me?.client.name}>
      <div className="tq">
        <nav className="tq-tabs" aria-label="Reservas">
          <button
            type="button"
            className={view === "orcamento" || view === "revisar" ? "on" : ""}
            onClick={() => setView("orcamento")}
          >
            Novo pedido
          </button>
          <button
            type="button"
            className={view === "minhas" || view === "enviado" ? "on" : ""}
            onClick={() => setView("minhas")}
          >
            Minhas reservas
          </button>
        </nav>

        {semServico && view !== "minhas" && (
          <EmptyState
            icon="calendar"
            title={`${shopName || "A creche"} ainda não recebe pedidos de reserva pelo app`}
            text="Nenhum serviço de creche ou hospedagem está cadastrado para pedido online. Para reservar, fale direto com a creche: entre na sua área e abra a aba Fale com a creche."
          >
            <Link className="btn" href={lojaLink(loja, "portal")}>Falar com a creche</Link>
          </EmptyState>
        )}
        {error && !semServico && view !== "minhas" && (
          <p className="cr-error" role="alert">
            {error}
          </p>
        )}
        {view === "orcamento" && options && f && !semServico && (
          <Orcamento
            options={options}
            f={f}
            set={set}
            quote={shownQuote}
            shopName={shopName}
            onNext={() => setView("revisar")}
          />
        )}
        {view === "revisar" && options && request && shownQuote && (
          <Revisar
            options={options}
            f={request}
            quote={shownQuote}
            tutor={me?.client.name ?? ""}
            busy={busy}
            onBack={() => setView("orcamento")}
            onSend={submit}
          />
        )}
        {view === "enviado" && sent && (
          <section className="tq-sent">
            <h1>Pedido enviado</h1>
            <p className="muted">
              {shopName} recebeu o seu pedido de {sent.title.toLowerCase()} para {sent.petName}.
            </p>
            <div className="cr-card">
              <strong>
                {sent.petName} · {sent.title}
              </strong>
              <p className="cr-sub">Total: {brl(sent.total)} · pagamento combinado com a creche na confirmação.</p>
              <ol className="tq-steps">
                <li>O pedido está pendente na fila da creche.</li>
                <li>A vaga só é garantida quando a creche confirma.</li>
                <li>Se a creche mudar algo, você aceita ou recusa em Minhas reservas.</li>
              </ol>
              <button type="button" className="btn" onClick={() => setView("minhas")}>
                Ver minhas reservas
              </button>
            </div>
          </section>
        )}
        {view === "minhas" && <Minhas slug={slug} />}
        {options && options.pets.length === 0 && view === "orcamento" && (
          <p className="muted">Cadastre um pet na sua área para pedir reserva.</p>
        )}
      </div>
      {hasCreche(shop.businessTypes) && (
        <nav className="tutor-bottom" aria-label="Portal do tutor">
          <Link href={lojaLink({ ...loja, slug }, "portal")}>
            <Icon name="hoje" size={22} /> Hoje
          </Link>
          <Link href={lojaLink({ ...loja, slug }, "portal/reservas")} aria-current="page">
            <Icon name="reservas" size={22} /> Reservar
          </Link>
          <Link href={lojaLink({ ...loja, slug }, "portal", "tab=avisos")}>
            <Icon name="chat" size={22} /> Mensagens
          </Link>
          <Link href={lojaLink({ ...loja, slug }, "portal", "tab=pets")}>
            <Icon name="paw" size={22} /> Meus pets
          </Link>
        </nav>
      )}
    </PortalFrame>
  );
}

/* ---------- Monte o orçamento ---------- */

function Orcamento({
  options,
  f,
  set,
  quote,
  shopName,
  onNext,
}: {
  options: QuoteOptions;
  f: QuoteInput;
  set: (p: Partial<QuoteInput>) => void;
  quote: Quote | null;
  shopName: string;
  onNext: () => void;
}) {
  const hotel = f.kind === "hotel";
  const days = f.days ?? [];
  const tier = options.transport.find((t) => t.productId === f.transportId) ?? options.transport[0] ?? null;
  const [extraDay, setExtraDay] = useState("");
  const minDay = today();
  const off = vanOff(f, options.noVanDays);
  const offDays = [...new Set([...off.ida, ...off.volta])].sort();

  const [busca, setBusca] = useState("");
  const pets = options.pets.filter((p) => p.name.toLowerCase().includes(busca.trim().toLowerCase()));
  // A saída só acompanha quando a entrada já é uma data que vale.
  const pickStart = (start: string) => {
    if (hotel) {
      const move = isDay(start) && start >= minDay && !(f.endDay && f.endDay > start);
      set({ startDay: start, ...(move ? { endDay: addDays(start, 1) } : {}) });
    } else {
      set({ startDay: start, days: [start, ...days.filter((d) => d !== f.startDay && d !== start)] });
    }
  };
  const escolherServico = (kind: "creche" | "hotel") =>
    kind === "creche"
      ? set({ kind: "creche", days: [f.startDay], endDay: undefined })
      : set({ kind: "hotel", days: [], endDay: f.endDay ?? addDays(f.startDay, 7) });

  const toggleTransport = (leg: "ida" | "volta", on: boolean) =>
    set({
      [leg]: on,
      transportId: on ? (f.transportId ?? tier?.productId ?? null) : f.transportId,
    } as Partial<QuoteInput>);

  return (
    <>
      <h1>Pedir reserva</h1>
      <p className="muted">Escolha o pet, o dia e o serviço. O valor aparece na hora, com vaga e lugar na van.</p>
      <h2 className="tq-h2">Qual pet?</h2>
      {options.pets.length > 1 && (
        <label className="tq-busca">
          <Icon name="search" size={20} />
          <input
            className="input"
            type="search"
            placeholder="Buscar pet"
            aria-label="Buscar pet"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      )}
      <div className="tq-pets" role="radiogroup" aria-label="Pet">
        {pets.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={f.petId === p.id}
            className={f.petId === p.id ? "on" : ""}
            onClick={() => set({ petId: p.id })}
          >
            <PetPortrait name={p.name} id={p.id} breed={p.breed} size={48} />
            <span>
              <strong>{p.name}</strong>
              <small>{p.breed || "Sem raça"}</small>
            </span>
          </button>
        ))}
        {pets.length === 0 && <p className="cr-sub">Nenhum pet com esse nome.</p>}
      </div>

      <div className="tq-grid">
        <div className="tq-stack">
          <section className="tq-bloco">
            <h3>Qual dia?</h3>
            <div className="tq-dias" role="group" aria-label="Próximos dias">
              {[0, 1, 2, 3].map((n) => {
                const d = addDays(minDay, n);
                return (
                  <button key={d} type="button" className={f.startDay === d ? "on" : ""} aria-pressed={f.startDay === d} onClick={() => pickStart(d)}>
                    {diaCurto(d)}
                  </button>
                );
              })}
            </div>
            {hotel ? (
              <div className="cr-two">
                <label className="field">
                  <span>Entrada</span>
                  <input
                    className="input"
                    type="date"
                    min={minDay}
                    value={f.startDay}
                    onChange={(e) => {
                      const start = e.target.value;
                      // A saída só acompanha quando a entrada já é uma data que vale.
                      const move = isDay(start) && start >= minDay && !(f.endDay && f.endDay > start);
                      set({ startDay: start, ...(move ? { endDay: addDays(start, 1) } : {}) });
                    }}
                  />
                </label>
                <label className="field">
                  <span>Saída</span>
                  <input
                    className="input"
                    type="date"
                    min={addDays(f.startDay, 1) || minDay}
                    value={f.endDay ?? ""}
                    onChange={(e) => set({ endDay: e.target.value })}
                  />
                </label>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>Dia da creche</span>
                  <input
                    className="input"
                    type="date"
                    min={minDay}
                    value={f.startDay}
                    onChange={(e) =>
                      set({
                        startDay: e.target.value,
                        days: [e.target.value, ...days.filter((d) => d !== f.startDay && d !== e.target.value)],
                      })
                    }
                  />
                </label>
                {days.filter(isDay).length > 1 && (
                  <div className="cr-chips">
                    {days.filter(isDay).map((d) => (
                      <span key={d} className="cr-chip on">
                        {wd(d)}{" "}
                        {d !== f.startDay && (
                          <button
                            type="button"
                            aria-label={`Tirar ${wd(d)}`}
                            className="tq-x"
                            onClick={() => set({ days: days.filter((x) => x !== d) })}
                          >
                            ✕
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
                <div className="tq-add">
                  <input
                    className="input"
                    type="date"
                    min={minDay}
                    value={extraDay}
                    onChange={(e) => setExtraDay(e.target.value)}
                    aria-label="Mais um dia de creche"
                  />
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={!isDay(extraDay) || extraDay < minDay || days.includes(extraDay)}
                    onClick={() => {
                      set({ days: [...new Set([f.startDay, ...days, extraDay])].filter(isDay).sort() });
                      setExtraDay("");
                    }}
                  >
                    Marcar mais um dia
                  </button>
                </div>
              </>
            )}
            {isPast(f.startDay) && (
              <p className="cr-error" role="alert">
                {hotel ? "A data de entrada já passou." : "Essa data já passou."} Escolha de hoje em diante.
              </p>
            )}
            <small className="cr-sub">
              {hotel
                ? quote?.nights
                  ? `${quote.nights} ${quote.nights === 1 ? "noite" : "noites"} de hotel`
                  : "Escolha entrada e saída"
                : `${Math.max(1, days.filter(isDay).length)} dia(s) de creche`}
            </small>
          </section>

          <section className="tq-bloco">
            <h3>Qual serviço?</h3>
            <div className="tq-linhas" role="radiogroup" aria-label="Tipo de reserva">
              {(["creche", ...(options.hotel ? ["hotel"] : [])] as ("creche" | "hotel")[]).map((k) => {
                const on = (k === "hotel") === hotel;
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} data-servico={k} onClick={() => escolherServico(k)}>
                    <ServiceIcon service={k satisfies ServiceKind} size={24} color={on ? "currentColor" : undefined} accent={on ? "var(--barra, var(--theme-dark))" : "#fff"} />
                    <span>{k === "hotel" ? "Hotel" : "Creche"}</span>
                    {on && <Icon name="check" size={20} />}
                  </button>
                );
              })}
            </div>
            {hotel ? (
              options.hotel && (
                <div className="tq-svc on">
                  <span>
                    <strong>{options.hotel.name}</strong>
                    <small>{options.hotel.note}</small>
                  </span>
                  <b>{brl(options.hotel.price)} / noite</b>
                </div>
              )
            ) : (
              <>
                {options.daycare && (
                  <label className={`tq-svc${!f.half ? " on" : ""}`}>
                    <input type="radio" name="dia" checked={!f.half} onChange={() => set({ half: false })} />
                    <span>
                      <strong>{options.daycare.name}</strong>
                      <small>{options.daycare.note}</small>
                    </span>
                    <b>{brl(options.daycare.price)}</b>
                  </label>
                )}
                {options.half && (
                  <label className={`tq-svc${f.half ? " on" : ""}`}>
                    <input type="radio" name="dia" checked={f.half} onChange={() => set({ half: true })} />
                    <span>
                      <strong>{options.half.name}</strong>
                      <small>{options.half.note}</small>
                    </span>
                    <b>{brl(options.half.price)}</b>
                  </label>
                )}
              </>
            )}
            {options.transport.length > 0 && (
              <>
                {!off.ida.length && (
                  <label className={`tq-svc${f.ida ? " on" : ""}`}>
                    <input type="checkbox" checked={f.ida} onChange={(e) => toggleTransport("ida", e.target.checked)} />
                    <span>
                      <strong>Transporte, ida · {wd(f.startDay)}</strong>
                      <small>Busca em casa</small>
                    </span>
                    <b>{tier ? brl(tier.price) : ""}</b>
                  </label>
                )}
                {!off.volta.length && (
                  <label className={`tq-svc${f.volta ? " on" : ""}`}>
                    <input
                      type="checkbox"
                      checked={f.volta}
                      onChange={(e) => toggleTransport("volta", e.target.checked)}
                    />
                    <span>
                      <strong>Transporte, volta · {wd(hotel ? (f.endDay ?? f.startDay) : f.startDay)}</strong>
                      <small>Entrega em casa</small>
                    </span>
                    <b>{tier ? brl(tier.price) : ""}</b>
                  </label>
                )}
                {offDays.length > 0 && (
                  <p className="cr-sub" role="status">
                    Sem van em {offDays.map(wd).join(", ")}.
                  </p>
                )}
                {options.transport.length > 1 && ((f.ida && !off.ida.length) || (f.volta && !off.volta.length)) && (
                  <label className="field">
                    <span>Faixa de distância</span>
                    <select
                      className="select"
                      value={f.transportId ?? tier?.productId ?? ""}
                      onChange={(e) => set({ transportId: e.target.value })}
                    >
                      {options.transport.map((t) => (
                        <option key={t.productId} value={t.productId}>
                          {t.name} · {brl(t.price)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {options.extras.map((x) => {
              const extras = f.extras ?? [];
              const on = extras.includes(x.productId);
              return (
                <label key={x.productId} className={`tq-svc${on ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) =>
                      set({
                        extras: e.target.checked
                          ? [...extras, x.productId]
                          : extras.filter((i) => i !== x.productId),
                      })
                    }
                  />
                  <span>
                    <strong>{x.name}</strong>
                    <small>{x.note}</small>
                  </span>
                  <b>{brl(x.price)}</b>
                </label>
              );
            })}
            <small className="cr-sub">O transporte é por trecho; ida e volta são dois trechos.</small>
          </section>

          {options.prices.length > 0 && (
            <section className="cr-card">
              <h3>Preços da {shopName}</h3>
              <ul className="tq-prices">
                {options.prices.map((p) => (
                  <li key={p.label}>
                    <span>{p.label}</span>
                    <b>{brl(p.price)}</b>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="tq-stack">
          <section className="cr-card">
            <h3>{hotel ? "Vaga e van nos seus dias" : "Vaga e van no seu dia"}</h3>
            {quote?.checks.map((c) => (
              <div key={c.label} className="tq-check">
                <span>{c.label}</span>
                <i className={`cr-pill ${c.ok ? "ok" : "danger"}`}>
                  {c.free === null ? "Sem limite" : c.ok ? `${c.free} de ${c.limit} livres` : "Cheia"}
                </i>
              </div>
            )) ?? <p className="cr-sub">Escolha as datas para ver as vagas.</p>}
            {quote?.blocked && (
              <div className="cr-alert danger" role="alert">
                <div>
                  <strong>Não dá para enviar assim</strong>
                  <p>{quote.blocked}</p>
                </div>
              </div>
            )}
          </section>
          {quote?.plan && (
            <section className="cr-card" aria-label="Seu plano">
              <h3>Seu plano</h3>
              {quote.plan.weeks.map((w) => (
                <div key={w.from} className="tq-check">
                  <span>Semana de {dm(w.from)}</span>
                  <i className={`cr-pill ${w.used >= w.limit ? "warn" : "ok"}`}>{weekPlanText(w)}</i>
                </div>
              ))}
              {quote.plan.singleDays.length > 0 && (
                <label className={`cr-check${f.single ? " on" : ""}`}>
                  <input type="checkbox" checked={!!f.single} onChange={(e) => set({ single: e.target.checked })} />
                  <span>
                    <strong>Reservar como diária avulsa</strong>
                    <small>
                      O plano não cobre {quote.plan.singleDays.map(wd).join(", ")}. Valor avulso:{" "}
                      {brl((f.half ? options.half : options.daycare)?.price ?? 0)} por dia.
                    </small>
                  </span>
                </label>
              )}
            </section>
          )}
          <section className="cr-card">
            <h3>Resumo</h3>
            {quote ? (
              <>
                <ul className="tq-prices">
                  {summarize(quote).map((l) => (
                    <li key={l.label}>
                      <span>{l.label}</span>
                      <b>{brl(l.total)}</b>
                    </li>
                  ))}
                </ul>
                <div className="tq-total">
                  <span>Total</span>
                  <b>{brl(quote.total)}</b>
                </div>
              </>
            ) : (
              <p className="cr-sub">O valor aparece aqui.</p>
            )}
            <p className="cr-sub">Pagamento: combinado com a creche na confirmação.</p>
            <div className="tq-cta">
              <button
                type="button"
                className="btn"
                disabled={!quote || !!quote.blocked || (!!quote.plan?.singleDays.length && !f.single)}
                onClick={onNext}
              >
                <Icon name="plus" size={20} /> Pedir reserva
              </button>
            </div>
            <p className="cr-sub">O pedido nasce pendente e não garante vaga até a creche confirmar.</p>
          </section>
        </aside>
      </div>
    </>
  );
}

function summarize(q: Quote): { label: string; total: number }[] {
  const out: { label: string; total: number }[] = [];
  const hotel = q.lines.find((l) => l.kind === "hotel");
  if (hotel) out.push({ label: `${hotel.qty} ${hotel.qty === 1 ? "noite" : "noites"} × ${brl(hotel.unit)}`, total: hotel.total });
  const days = q.lines.filter((l) => l.kind === "creche" || l.kind === "meia");
  if (days.length)
    out.push({
      label: `${days[0]!.label.split(" · ")[0]}${days.length > 1 ? ` × ${days.length}` : ` · ${wd(days[0]!.day!)}`}`,
      total: days.reduce((s, l) => s + l.total, 0),
    });
  const legs = q.lines.filter((l) => l.kind === "transporte_ida" || l.kind === "transporte_volta");
  if (legs.length)
    out.push({
      label: `Transporte, ${legs.length} ${legs.length === 1 ? "trecho" : "trechos"}`,
      total: legs.reduce((s, l) => s + l.total, 0),
    });
  for (const l of q.lines.filter((x) => x.kind === "extra")) out.push({ label: l.label, total: l.total });
  return out;
}

/* ---------- Revisar o pedido ---------- */

function Revisar({
  options,
  f,
  quote,
  tutor,
  busy,
  onBack,
  onSend,
}: {
  options: QuoteOptions;
  f: QuoteInput;
  quote: Quote;
  tutor: string;
  busy: boolean;
  onBack: () => void;
  onSend: () => void;
}) {
  const pet = options.pets.find((p) => p.id === f.petId);
  return (
    <>
      <h1>Revisar o pedido</h1>
      <p className="muted">Confira antes de enviar. A creche revalida a vaga na confirmação.</p>
      <div className="tq-grid">
        <section className="cr-card">
          <header>
            <div>
              <h3>
                {pet?.name} · {pet?.breed || "Sem raça"}
              </h3>
              <p className="cr-sub">Tutor: {tutor}</p>
            </div>
            {options.customerSince && <i className="cr-pill warn">Cliente desde {options.customerSince}</i>}
          </header>
          <ul className="tq-prices">
            {quote.lines.map((l, i) => (
              <li key={`${l.productId}-${i}`}>
                <span>{l.label}</span>
                <b>{brl(l.total)}</b>
              </li>
            ))}
          </ul>
          <div className="tq-total">
            <span>Total</span>
            <b>{brl(quote.total)}</b>
          </div>
          <p className="cr-sub">Pagamento: combinado com a creche na confirmação. Nenhuma cobrança agora.</p>
        </section>
        <aside className="tq-stack">
          <section className="cr-card">
            <i className="cr-pill warn">O que acontece depois</i>
            <ol className="tq-steps">
              <li>O pedido chega pendente na fila da creche.</li>
              <li>A vaga só é garantida quando a creche confirma.</li>
              <li>Se a creche confirmar mudando algo, você é avisado no app e aceita ou recusa.</li>
              <li>Sem vaga, o pedido volta como recusado, com o motivo.</li>
            </ol>
          </section>
          <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={onSend}>
            {busy ? "Enviando…" : "Enviar pedido"}
          </button>
          <button type="button" className="btn ghost" onClick={onBack}>
            Voltar ao orçamento
          </button>
        </aside>
      </div>
    </>
  );
}

/* ---------- Minhas reservas ---------- */

const STATUS: Record<RequestView["status"], [string, string]> = {
  pendente: ["Pendente", "warn"],
  aguardando_tutor: ["Aguardando você", "info"],
  confirmada: ["Confirmado", "ok"],
  recusada: ["Recusado", "danger"],
  cancelada: ["Cancelado", ""],
};

function Minhas({ slug }: { slug: string }) {
  const toast = useToast();
  const [items, setItems] = useState<RequestView[] | null>(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(
    () =>
      requestsApi.list(slug).then(
        (r) => setItems(r.requests),
        (e) => toast(friendly(e), "error"),
      ),
    [slug, toast],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function run(id: string, fn: () => Promise<RequestView>, msg: string) {
    setBusy(id);
    try {
      await fn();
      toast(msg, "ok");
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy("");
    }
  }

  if (!items) return <Skeletons count={2} height={110} />;
  return (
    <>
      <h1>Minhas reservas</h1>
      <p className="muted">Pedidos enviados e a resposta da creche.</p>
      {items.length === 0 && (
        <div className="cr-empty-box">
          <strong>Nenhum pedido ainda</strong>
          <p>Use Pedir reserva para montar o primeiro orçamento.</p>
        </div>
      )}
      <div className="tq-stack">
        {items.map((r) => {
          const [label, tone] = STATUS[r.status];
          return (
            <article key={r.id} className="cr-card">
              <header>
                <h3>
                  {r.petName} · {r.title}
                </h3>
                <i className={`cr-pill ${tone}`}>{label}</i>
              </header>
              {r.status === "pendente" && (
                <p className="cr-sub">
                  Enviado. A vaga só é garantida quando a creche confirmar. Total {brl(r.total)}.
                </p>
              )}
              {r.status === "confirmada" && <p className="cr-sub">A vaga está garantida. Total {brl(r.total)}.</p>}
              {(r.status === "pendente" || r.status === "confirmada") && (
                <p className="cr-sub">
                  {r.payment
                    ? `Pagamento registrado: ${brl(r.payment.amount)} em ${dm(r.payment.day)}.`
                    : "Aguardando pagamento. Pague direto à creche e envie o comprovante."}
                </p>
              )}
              {r.status === "aguardando_tutor" && r.proposal && (
                <>
                  <p className="cr-sub">A creche confirmou com mudança. A vaga só é garantida quando você aceitar.</p>
                  <div className="cr-alert warn">
                    <div>
                      <strong>{r.proposal.changes.join(" · ")}</strong>
                      {r.proposal.message && <p>{r.proposal.message}</p>}
                      <p>
                        {r.proposal.startDay === r.startDay && r.proposal.endDay === r.endDay
                          ? ""
                          : `Novas datas: ${dm(r.proposal.startDay)} a ${dm(r.proposal.endDay)}. `}
                        Novo total: <b>{brl(r.proposal.total)}</b> <s>{brl(r.total)}</s>
                      </p>
                    </div>
                  </div>
                </>
              )}
              {(r.status === "recusada" || r.status === "cancelada") && (
                <div className="cr-alert">
                  <div>
                    <strong>
                      {r.refusedBy === "tutor"
                        ? "Recusado por você"
                        : r.status === "cancelada"
                          ? "Cancelado por você"
                          : "Recusado pela creche"}
                    </strong>
                    {r.refuseReason && <p>{r.refuseReason}</p>}
                  </div>
                </div>
              )}
              <div className="tq-actions">
                {r.status === "aguardando_tutor" && (
                  <>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy === r.id}
                      onClick={() => void run(r.id, () => requestsApi.accept(slug, r.id), "Reserva confirmada.")}
                    >
                      Aceitar mudança
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={busy === r.id}
                      onClick={() => void run(r.id, () => requestsApi.refuse(slug, r.id), "Mudança recusada.")}
                    >
                      Recusar
                    </button>
                  </>
                )}
                {r.status === "pendente" && (
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={busy === r.id}
                    onClick={() => void run(r.id, () => requestsApi.cancel(slug, r.id), "Pedido cancelado.")}
                  >
                    Cancelar pedido
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

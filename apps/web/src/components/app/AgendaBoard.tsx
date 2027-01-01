"use client";

import type { Appointment, Client, Employee, Product, TurmasDay } from "@petsystem/contracts";
import { LABELS, roleInBusinessTypes } from "@petsystem/contracts";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { CardServico, nomeAcessivel, servicoDoAtendimento } from "@/components/CardServico";
import { PetPortrait, type ServiceKind } from "@/components/design";
import { Icon } from "@/components/Icon";
import { EmptyState } from "@/components/ui";
import { Lugares } from "@/components/creche/Lugares";
import { agendaApi, clientsApi, crecheApi, employeesApi, productsApi } from "@/lib/api";
import { hasCreche } from "@/lib/theme";
import { addDays, hhmm, layoutOverlaps, longDay, minuteOfDay, minutesOf, shortDay, shortDayMonth, toDay, weekStart } from "@/lib/dates";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { AppointmentDetail } from "./AppointmentDetail";
import { AppointmentForm, type Draft } from "./AppointmentForm";

const ROW = 30; // minutos por linha da grade
const PX_MAX = 2; // pixels por minuto no desktop
const NONE = "__none";
const TOP = 14; // PET-94: espaço no topo da grade para o rótulo 08:00 não ficar atrás do cabeçalho fixo
const CARD_MIN = 58; // altura mínima do cartão: cabe nome e serviço, e é alvo de toque
/** Primeiro horário da grade depois de agora (horário que já começou não abre agendamento). */
const proximoHorario = (minuto: number) => (Math.floor(minuto / 30) + 1) * 30;
const SLICE_MIN = 120; // largura mínima de cada fatia quando atendimentos coincidem

export function AgendaBoard() {
  const { me } = useSession();
  const toast = useToast();
  const params = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<"dia" | "semana">("dia");
  const [day, setDay] = useState(() => {
    const dia = params.get("dia");
    return dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : toDay(new Date());
  });
  // Atendimentos do período carregado; trocar de dia mostra o carregamento até a resposta chegar.
  const [loaded, setLoaded] = useState<{ key: string; items: Appointment[] } | null>(null);
  const [tick, setTick] = useState(0);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [services, setServices] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [draft, setDraft] = useState<Draft | null>(() => {
    // Atalho "Agendar" do topo: abre o formulário no próximo horário livre de hoje.
    if (params.get("novo") !== "1") return null;
    const d = new Date();
    const o = minutesOf(me?.shop.opensAt ?? "08:00");
    const c = minutesOf(me?.shop.closesAt ?? "19:00");
    const m = Math.min(Math.max(proximoHorario(d.getHours() * 60 + d.getMinutes()), o), c - 30);
    return { day: toDay(d), minute: m, employeeId: null };
  });
  const [open, setOpen] = useState<Appointment | null>(null);
  // Semana: "todos" ou o id de um profissional (filtro da grade da semana).
  const [pro, setPro] = useState<string>("todos");
  const [now, setNow] = useState(() => new Date());
  // PET-94: no notebook a grade do dia inteiro precisa caber sem rolar; os pixels por minuto
  // encolhem até o dia caber na altura livre e voltam a 2 no desktop.
  const [px, setPx] = useState(PX_MAX);

  const opens = minutesOf(me?.shop.opensAt ?? "08:00");
  const closes = minutesOf(me?.shop.closesAt ?? "19:00");
  // A grade vai do primeiro ao último atendimento quando eles passam do horário de funcionamento.
  // Creche e hotel não têm hora na grade: vão para os lugares do topo (quadro 02).
  const isCreche = hasCreche(me?.shop.businessTypes);
  const inGrid = (a: Appointment) => !(isCreche && a.service.occupiesSlot);
  const shownItems = (loaded?.items ?? []).filter((a) => a.status !== "cancelado" && inGrid(a));
  const gridStart = Math.min(opens, ...shownItems.map((a) => Math.floor(minuteOfDay(a.startsAt) / 60) * 60));
  const gridEnd = Math.max(closes, ...shownItems.map((a) => Math.ceil(minuteOfDay(a.endsAt) / 60) * 60));
  const from = view === "dia" ? day : weekStart(day);

  useEffect(() => {
    Promise.all([employeesApi.list(), productsApi.list({ category: "servico" }), clientsApi.list()]).then(
      ([e, s, c]) => {
        setEmployees(e.filter((x) => x.active));
        setServices(s);
        setClients(c);
      },
      (err) => toast(friendly(err), "error"),
    );
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, [toast]);

  // PET-94: a grade do dia cabe na altura livre do notebook (topbar + barra + cabeçalho + folga).
  useEffect(() => {
    const fit = () => {
      const avail = window.innerHeight - 240;
      // Revisão de experiência: linha de hora com no mínimo 40 px (ROW é 30 minutos); abaixo
      // disso a grade rola dentro do cartão em vez de comprimir os slots.
      setPx(Math.max(4 / 3, Math.min(PX_MAX, avail / ((gridEnd - gridStart) * 60))));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [gridEnd, gridStart]);

  const key = `${view}-${from}-${tick}`;
  const items = loaded?.key === key ? loaded.items : null;
  const load = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    agendaApi.list(from, view === "dia" ? 1 : 7).then(
      (list) => setLoaded({ key: `${view}-${from}-${tick}`, items: list }),
      (err) => toast(friendly(err), "error"),
    );
  }, [from, view, tick, toast]);

  // O cartão de "Próximos dias" abre a agenda já no dia pedido (?dia=AAAA-MM-DD).
  useEffect(() => {
    const dia = params.get("dia");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) setDay(dia);
  }, [params]);

  // Atalho "Agendar" do topo abre o formulário já no horário mais próximo.
  useEffect(() => {
    if (params.get("novo") === "1") router.replace("/app/agenda/");
  }, [params, router]);

  // Lugares do dia por turma e hotel (só creche, só na visão do dia).
  const [lugares, setLugares] = useState<{ day: string; data: TurmasDay | null } | null>(null);
  const [lugaresTick, setLugaresTick] = useState(0);
  useEffect(() => {
    if (!isCreche || view !== "dia") return;
    crecheApi.turmas(day).then(
      (data) => setLugares({ day, data }),
      () => setLugares({ day, data: null }),
    );
  }, [isCreche, view, day, tick, lugaresTick]);

  // Colunas: profissionais com agenda + "sem profissional" quando houver atendimento assim.
  const visible = useMemo(() => items?.filter((a) => a.status !== "cancelado") ?? [], [items]);
  const gridItems = useMemo(() => visible.filter(inGrid), [visible, isCreche]); // eslint-disable-line react-hooks/exhaustive-deps
  const columns = useMemo(() => {
    // Banho/tosa e veterinária sempre têm coluna; os demais, só quando têm atendimento no período.
    // PET-212: função de tipo de negócio desligado não ganha coluna, nem com atendimento no período.
    const pros = employees
      .filter((e) => roleInBusinessTypes(e.role, me?.shop.businessTypes))
      .filter((e) => ["banho", "veterinario"].includes(e.role) || gridItems.some((a) => a.employee?.id === e.id));
    const cols = pros.map((e) => ({ id: e.id, name: e.name, role: LABELS.role[e.role] }));
    // Atendimento sem profissional, ou de quem não tem coluna (função de tipo desligado), cai em "Sem profissional".
    if (gridItems.some((a) => !a.employee || !pros.some((e) => e.id === a.employee!.id)) || cols.length === 0) cols.push({ id: NONE, name: "Sem profissional", role: isCreche ? "Encaixes" : "Creche e encaixes" });
    return cols;
  }, [employees, gridItems, isCreche, me?.shop.businessTypes]);

  const realIds = new Set(columns.filter((c) => c.id !== NONE).map((c) => c.id));
  const rows = Array.from({ length: Math.ceil((gridEnd - gridStart) / ROW) }, (_, i) => gridStart + i * ROW);
  /** Cada coluna com os cartões no horário deles; os que coincidem ficam lado a lado. */
  const laidColumns = columns.map((c) => {
    const mine = gridItems.filter((a) => (c.id === NONE ? !a.employee || !realIds.has(a.employee.id) : a.employee?.id === c.id));
    const minMinutes = CARD_MIN / px;
    const laid = layoutOverlaps(
      mine.map((a) => {
        const start = minuteOfDay(a.startsAt);
        // cartão curto ocupa a altura mínima: conta para não cobrir o seguinte
        return { a, start, end: Math.max(minuteOfDay(a.endsAt), start + minMinutes) };
      }),
    );
    return { ...c, laid, parallel: Math.max(1, ...laid.map((l) => l.cols)) };
  });
  // Coluna com muitos atendimentos ao mesmo tempo alarga (a grade rola) para o cartão seguir legível.
  const template = `56px ${laidColumns.map((c) => `minmax(${Math.max(240, c.parallel * SLICE_MIN)}px, 1fr)`).join(" ")}`;
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const weekVisible = visible.filter((a) => pro === "todos" || (pro === NONE ? !a.employee || !realIds.has(a.employee.id) : a.employee?.id === pro));
  const weekOf = (d: string) => weekVisible.filter((a) => toDay(new Date(a.startsAt)) === d);
  // Como no Dia: creche e hotel não têm hora na grade (vão para a faixa do dia, no topo).
  // PET-244: "Dia todo" é o atendimento sem profissional (a regra da coluna Sem profissional) de creche e hotel.
  // Estadia com profissional não entra na faixa: vira cartão na coluna do dia, como os demais.
  const emDiaTodo = (a: Appointment) => !a.employee && (!inGrid(a) || ["creche", "hotel"].includes(servicoDoAtendimento(a.service) ?? ""));
  const weekGridOf = (d: string) => weekOf(d).filter((a) => !emDiaTodo(a));
  const weekStaysOf = (d: string) => weekOf(d).filter(emDiaTodo);
  const petsDistintos = (list: Appointment[]) => new Set(list.map((a) => a.pet.id)).size;
  const weekLaid = (d: string) =>
    layoutOverlaps(
      weekGridOf(d).map((a) => {
        // Início e fim ficam dentro da grade e do mesmo dia, nunca por cima do cabeçalho.
        const start = Math.max(gridStart, minuteOfDay(a.startsAt));
        const fim = toDay(new Date(a.endsAt)) === d ? minuteOfDay(a.endsAt) : gridEnd;
        return { a, start, end: Math.min(gridEnd, Math.max(fim, start + CARD_MIN / px)) };
      }),
    );
  const isToday = day === toDay(now);
  const nowMinute = now.getHours() * 60 + now.getMinutes();
  /** PET-244: horário de início que já passou não abre novo agendamento. */
  const isPastSlot = (d: string, m: number) => d < toDay(now) || (d === toDay(now) && m <= nowMinute);

  function onSaved(a: Appointment) {
    setDraft(null);
    toast(`${a.pet.name} agendado para ${shortDayMonth(toDay(new Date(a.startsAt)))} às ${hhmm(minuteOfDay(a.startsAt))}.`);
    load();
  }
  function onChanged(a: Appointment) {
    setOpen(a);
    setLoaded((s) => (s ? { ...s, items: s.items.map((x) => (x.id === a.id ? a : x)) } : s));
    if (toDay(new Date(a.startsAt)) !== day && view === "dia") load();
    // Cancelar, faltar ou concluir muda os lugares do dia: recarrega o topo sem refazer a grade.
    else setLugaresTick((t) => t + 1);
  }

  /** "Paçoca, creche, Diária às 8h00, agendado": pet, serviço, o que é, a hora e a situação. */
  const rotuloDe = (a: Appointment, sv: ServiceKind) =>
    nomeAcessivel(a.pet.name, sv, `${a.service.name} às ${hhmm(minuteOfDay(a.startsAt))}, ${LABELS.status[a.status].toLowerCase()}`);
  /** A ilustração do próprio pet (a mesma do quadro do Hoje), à direita do cartão. */
  const retratoDe = (a: Appointment, size: number) => <PetPortrait name={a.pet.name} id={a.pet.id} species={a.pet.species} breed={a.pet.breed} size={size} />;
  const card = (a: Appointment, style?: CSSProperties) => {
    const sv = servicoDoAtendimento(a.service);
    // Creche, hotel e banho levam o card inteiro do serviço; consulta e van seguem na etiqueta de sempre.
    if (sv)
      return (
        <CardServico
          key={a.id}
          servico={sv}
          tamanho="semana"
          className={`appt st-${a.status}`}
          nome={a.pet.name}
          {...(a.source === "online" ? { nomeExtra: <span className="online-dot" title="Agendado pelo tutor">online</span> } : {})}
          situacao={a.service.name}
          extra={<small className="cs-tutor">Tutor: {a.client.name}</small>}
          nota={LABELS.status[a.status]}
          faixa={hhmm(minuteOfDay(a.startsAt))}
          retrato={retratoDe(a, 32)}
          raiz={{ onClick: () => setOpen(a), rotulo: rotuloDe(a, sv), ...(style ? { style } : {}) }}
        />
      );
    return (
      <button key={a.id} className={`appt st-${a.status}`} style={style} onClick={() => setOpen(a)}>
        <span className="t num">{hhmm(minuteOfDay(a.startsAt))}</span>
        <strong>{a.pet.name}{a.source === "online" && <span className="online-dot" title="Agendado pelo tutor">online</span>}</strong>
        <small>{a.service.name}</small>
        <span className="appt-retrato">{retratoDe(a, 30)}</span>
      </button>
    );
  };

  return (
    <div className="agenda">
      <div className="agenda-bar">
        <div className="nav-days">
          <button className="icon-btn" aria-label="Anterior" onClick={() => setDay(addDays(day, view === "dia" ? -1 : -7))}><Icon name="left" /></button>
          <button className="btn sm ghost" onClick={() => setDay(toDay(new Date()))}>Hoje</button>
          <button className="icon-btn" aria-label="Próximo" onClick={() => setDay(addDays(day, view === "dia" ? 1 : 7))}><Icon name="right" /></button>
          <h2>{view === "dia" ? <><span className="hide-sm">{longDay(day)}</span><span className="show-sm">{shortDayMonth(day)}</span></> : `Semana de ${shortDayMonth(from)}`}</h2>
        </div>
        <div className="segmented" role="group" aria-label="Visualização">
          <button aria-pressed={view === "dia"} onClick={() => setView("dia")}>Dia</button>
          <button aria-pressed={view === "semana"} onClick={() => setView("semana")}>Semana</button>
        </div>
        <button className="btn" onClick={() => setDraft({ day, minute: Math.max(opens, Math.min(closes - ROW, proximoHorario(nowMinute))), employeeId: null })}>
          <Icon name="plus" size={18} /> Agendar
        </button>
      </div>

      {view === "dia" ? (
        <>
          {isCreche &&
            (lugares?.day === day && lugares.data ? (
              <Lugares data={lugares.data} onChanged={(msg) => (toast(msg), load())} />
            ) : lugares?.day === day ? (
              <p className="lugares-erro" role="alert">
                Não foi possível carregar os lugares do dia. O quadro de horários segue abaixo.
              </p>
            ) : (
              <div className="skeleton" style={{ height: 120, marginBottom: 16 }} />
            ))}
          <div className="day-grid card" style={{ "--cols": columns.length, "--px": px } as CSSProperties}>
            <div className="grid-head" style={{ gridTemplateColumns: template }}>
              <span className="grid-hora">Hora</span>
              {columns.map((c) => (
                <div key={c.id} className="col-head"><strong>{c.name}</strong><small>{c.role}</small></div>
              ))}
            </div>
            <div className="grid-body" style={{ height: (gridEnd - gridStart) * px + TOP, gridTemplateColumns: template }}>
              <div className="hours">
                {rows.map((m) => <span key={m} style={{ top: TOP + (m - gridStart) * px }}>{m % 60 === 0 ? hhmm(m) : ""}</span>)}
              </div>
              {laidColumns.map((c) => (
                <div key={c.id} className="col">
                  {rows.map((m) => (
                    <button
                      key={m}
                      className="slot"
                      style={{ top: TOP + (m - gridStart) * px, height: Math.max(40, ROW * px) }}
                      aria-label={`Agendar às ${hhmm(m)} com ${c.name}`}
                      disabled={isPastSlot(day, m)}
                      onClick={() => setDraft({ day, minute: m, employeeId: c.id === NONE ? null : c.id })}
                    />
                  ))}
                  {c.laid.map(({ a, start, end, col, cols }, i) =>
                    card(a, {
                      top: TOP + (start - gridStart) * px,
                      height: Math.max(CARD_MIN, (end - start) * px - 4),
                      left: `calc(${(col / cols) * 100}% + 3px)`,
                      width: `calc(${100 / cols}% - 6px)`,
                      animationDelay: `${i * 30}ms`,
                    }),
                  )}
                </div>
              ))}
              {isToday && nowMinute >= gridStart && nowMinute <= gridEnd && (
                <div className="now-line" style={{ top: TOP + (nowMinute - gridStart) * px }} aria-hidden="true"><span /></div>
              )}
              {/* Revisão de experiência: o dia sem atendimentos diz isso sobre a grade, com o botão
                  Agendar, igual ao estado vazio do painel. */}
              {items !== null && visible.length === 0 && (
                <div className="grid-empty">
                  <strong>{isToday ? "Nenhum atendimento hoje" : "Nenhum atendimento neste dia"}</strong>
                  <span>Toque numa hora livre da grade ou em Agendar para marcar o primeiro.</span>
                  <button
                    className="btn sm"
                    onClick={() => setDraft({ day, minute: Math.max(opens, Math.min(closes - ROW, proximoHorario(nowMinute))), employeeId: null })}
                  >
                    <Icon name="plus" size={16} /> Agendar
                  </button>
                </div>
              )}
            </div>
            {!items && <div className="grid-loading skeleton" />}
          </div>

          <div className="day-list">
            {items === null ? (
              <div className="skeleton" style={{ height: 200 }} />
            ) : visible.length ? (
              <ul>
                {visible.map((a) => {
                  const sv = servicoDoAtendimento(a.service);
                  return (
                    <li key={a.id}>
                      {sv ? (
                        <CardServico
                          servico={sv}
                          tamanho="linha"
                          className={`list-appt st-${a.status}`}
                          nome={a.pet.name}
                          nomeExtra={a.source === "online" ? <span className="online-dot">online</span> : null}
                          situacao={a.service.name}
                          faixa={hhmm(minuteOfDay(a.startsAt))}
                          extra={
                            <>
                              <small className="cs-tutor">Tutor: {a.client.name}</small>
                              {a.employee && <small className="list-appt-pro">{a.employee.name}</small>}
                            </>
                          }
                          nota={LABELS.status[a.status]}
                          retrato={retratoDe(a, 44)}
                          raiz={{ onClick: () => setOpen(a), rotulo: rotuloDe(a, sv) }}
                        />
                      ) : (
                        <button className={`list-appt st-${a.status}`} onClick={() => setOpen(a)}>
                          <span className="t num">{hhmm(minuteOfDay(a.startsAt))}</span>
                          <div>
                            <strong>{a.pet.name} <small className="muted">· {a.client.name}</small>{a.source === "online" && <span className="online-dot">online</span>}</strong>
                            <small>{a.service.name}</small>
                            {a.employee && <small className="list-appt-pro">{a.employee.name}</small>}
                          </div>
                          <span className="list-appt-fim">
                            <span className="badge gray">{LABELS.status[a.status]}</span>
                            {retratoDe(a, 40)}
                          </span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon="calendar" title="Nenhum atendimento neste dia" text="Toque em Agendar para marcar o primeiro." />
            )}
          </div>
        </>
      ) : (
        <>
          <div className="week-pros" role="group" aria-label="Profissional">
            {[{ id: "todos", name: "Todos" }, ...columns.filter((c) => c.id !== NONE)].map((c) => (
              <button key={c.id} className="chip" aria-pressed={pro === c.id} onClick={() => setPro(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="week-grid card" style={{ "--px": px } as CSSProperties}>
            <div className="grid-head week-grid-head">
              <span className="grid-hora">Hora</span>
              {weekDays.map((d) => (
                <button key={d} className={`week-grid-dia${d === toDay(now) ? " today" : ""}`} onClick={() => (setDay(d), setView("dia"))}>
                  <strong>{shortDay(d)}</strong>
                  <small>{weekOf(d).length} {weekOf(d).length === 1 ? "horário" : "horários"}</small>
                </button>
              ))}
            </div>
            {weekDays.some((d) => weekStaysOf(d).length > 0) && (
              <div className="week-grid-head week-grid-estadias">
                <span className="grid-hora">Dia todo</span>
                {weekDays.map((d) => {
                  const stays = weekStaysOf(d);
                  if (!stays.length) return <div key={d} className="week-grid-estadia" />;
                  const creche = petsDistintos(stays.filter((a) => servicoDoAtendimento(a.service) !== "hotel"));
                  const hotel = petsDistintos(stays.filter((a) => servicoDoAtendimento(a.service) === "hotel"));
                  return (
                    <button key={d} className="week-grid-estadia" aria-label={`Ver ${shortDay(d)}: atendimentos de dia todo`} onClick={() => (setDay(d), setView("dia"))}>
                      {creche > 0 && <span className="wk-tag wk-creche">{creche} {creche === 1 ? "pet" : "pets"} na creche</span>}
                      {hotel > 0 && <span className="wk-tag wk-hotel">{hotel} {hotel === 1 ? "pet" : "pets"} no hotel</span>}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="grid-body week-grid-body" style={{ height: (gridEnd - gridStart) * px + TOP }}>
              <div className="hours">
                {rows.map((m) => <span key={m} style={{ top: TOP + (m - gridStart) * px }}>{m % 60 === 0 ? hhmm(m) : ""}</span>)}
              </div>
              {weekDays.map((d) => {
                const laid = weekLaid(d);
                // PET-268: horário tocado por um cartão do dia não ganha botão (nem foco, nem leitor de tela).
                const coberto = (m: number) => laid.some((l) => l.start < m + ROW && l.end > m);
                return (
                <div key={d} className="col">
                  {rows.filter((m) => !coberto(m)).map((m) => (
                    <button
                      key={m}
                      className="slot"
                      style={{ top: TOP + (m - gridStart) * px, height: ROW * px }}
                      aria-label={`Agendar ${shortDay(d)} às ${hhmm(m)}`}
                      disabled={isPastSlot(d, m)}
                      onClick={() => setDraft({ day: d, minute: m, employeeId: pro === "todos" || pro === NONE ? null : pro })}
                    />
                  ))}
                  {laid.map(({ a, start, end, col, cols }) => {
                    const sv = servicoDoAtendimento(a.service);
                    const h = Math.max(CARD_MIN, (end - start) * px - 4);
                    return (
                      <button
                        key={a.id}
                        className={`wk-appt st-${a.status}${sv ? ` wk-${sv}` : ""}`}
                        data-compacto={h < 76 ? "1" : undefined}
                        style={{ top: TOP + (start - gridStart) * px, height: h, left: `calc(${(col / cols) * 100}% + 2px)`, width: `calc(${100 / cols}% - 4px)` }}
                        aria-label={sv ? rotuloDe(a, sv) : `${a.pet.name}, ${a.service.name} às ${hhmm(minuteOfDay(a.startsAt))}`}
                        onClick={() => setOpen(a)}
                      >
                        <strong>{a.pet.name}</strong>
                        <span className="num">{hhmm(minuteOfDay(a.startsAt))}</span>
                        <small>{a.service.name}</small>
                        {a.employee && <small>{a.employee.name}</small>}
                      </button>
                    );
                  })}
                </div>
                );
              })}
              {items !== null && weekVisible.length === 0 && (
                <div className="grid-empty">
                  <strong>Nenhum atendimento nesta semana</strong>
                  <span>Toque numa hora livre da grade ou em Agendar para marcar o primeiro.</span>
                </div>
              )}
            </div>
            {!items && <div className="grid-loading skeleton" />}
          </div>

          <div className="week">
            {weekDays.map((d) => {
              const list = weekOf(d);
              return (
                <section key={d} className={`week-day card${d === toDay(now) ? " today" : ""}`}>
                  <header>
                    <button className="link-btn" onClick={() => (setDay(d), setView("dia"))}>{shortDay(d)}</button>
                    <span className="badge gray">{list.length}</span>
                  </header>
                  {items === null ? <div className="skeleton" style={{ height: 80 }} /> : list.map((a) => card(a))}
                </section>
              );
            })}
          </div>
        </>
      )}

      <AppointmentForm
        draft={draft}
        clients={clients}
        services={services}
        employees={employees}
        opensAt={me?.shop.opensAt ?? "08:00"}
        closesAt={me?.shop.closesAt ?? "19:00"}
        onClose={() => setDraft(null)}
        onSaved={onSaved}
      />
      <AppointmentDetail appointment={open} employees={employees} onClose={() => setOpen(null)} onChanged={onChanged} />
    </div>
  );
}

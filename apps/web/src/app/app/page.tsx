"use client";

import type { Appointment, Dashboard, DueVaccine, Note, TutorNotice } from "@petsystem/contracts";
import { LABELS, NOTE_PRIORITIES } from "@petsystem/contracts";
import Link from "next/link";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { HojeCreche } from "@/components/creche/Hoje";
import { GettingStarted } from "@/components/app/GettingStarted";
import { PageHeader, useLayout } from "@/components/app/PageHeader";
import { BarChart } from "@/components/BarChart";
import { Icon } from "@/components/Icon";
import { Avatar, EmptyState, Skeletons, StatCard } from "@/components/ui";
import { agendaApi, clinicApi, noticesApi, notesApi, reportsApi } from "@/lib/api";
import { brDate } from "@/lib/clinic";
import { toDay } from "@/lib/dates";
import { occupancyByDay, type OccupancyDay } from "@/lib/ocupacao";
import { brl, kpiBrl, when } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const LONG_DATE = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function TutorNoticeCard() {
  const toast = useToast();
  const [notices, setNotices] = useState<TutorNotice[]>([]);
  const [text, setText] = useState("");
  const [day, setDay] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    noticesApi.list().then(setNotices, () => undefined);
  }, []);

  async function send(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    try {
      const created = await noticesApi.send({ text: value, day: day || undefined });
      setNotices((all) => [created, ...all]);
      setText("");
      setDay("");
      toast("Aviso enviado aos tutores por e-mail.", "ok");
    } catch (err) {
      toast(friendly(err), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card panel rise" style={{ ["--i" as string]: 4 }}>
      <header>
        <h3>Aviso aos tutores</h3>
      </header>
      <form className="form" onSubmit={send}>
        <label className="field">
          <span>Mensagem</span>
          <input
            className="input"
            maxLength={300}
            required
            placeholder="Ex.: amanhã não tem transporte"
            aria-label="Mensagem do aviso"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Data (opcional)</span>
          <input
            className="input"
            type="date"
            aria-label="Data do aviso"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <div className="form-actions">
          <button className="btn" disabled={sending}>
            Enviar por e-mail
          </button>
        </div>
      </form>
      {notices.length ? (
        <ul className="notes">
          {notices.slice(0, 5).map((n) => (
            <li key={n.id}>
              <span>{n.text}</span>
              {n.day && <span className="badge gray">{brDate(n.day)}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nenhum aviso enviado ainda.</p>
      )}
    </section>
  );
}

const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });

/** PET-107: ocupação de hoje e dos próximos 6 dias, só com atendimentos da agenda. */
function OccupancyCard({ days }: { days: OccupancyDay[] | null }) {
  return (
    <section className="card panel rise" style={{ ["--i" as string]: 2 }} aria-label="Ocupação dos próximos 7 dias">
      <header>
        <h3>Ocupação dos próximos 7 dias</h3>
      </header>
      {!days ? (
        <Skeletons count={3} height={44} />
      ) : (
        <>
          <ul className="occupancy">
            {days.map((d, i) => (
              <li key={d.day} data-day={d.day}>
                <span>
                  {i === 0 ? "Hoje" : `${WEEKDAY.format(new Date(`${d.day}T12:00:00`))}, ${brDate(d.day).slice(0, 5)}`}
                </span>
                <strong className="num">
                  {d.count} {d.count === 1 ? "atendimento" : "atendimentos"}
                </strong>
              </li>
            ))}
          </ul>
          <p className="muted small">Não contam atendimentos cancelados nem faltas.</p>
        </>
      )}
    </section>
  );
}

function DashboardClassic() {
  const { me } = useSession();
  const layout = useLayout();
  const creche = layout === "creche";
  const toast = useToast();
  const [data, setData] = useState<Dashboard | null>(null);
  const [today, setToday] = useState<Appointment[] | null>(null);
  const [due, setDue] = useState<DueVaccine[] | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<Note["priority"]>("normal");
  const [error, setError] = useState("");
  /** "Ver mais" do painel da creche: receita de 14 dias e aviso aos tutores (PET-55). */
  const [more, setMore] = useState(false);
  const [now] = useState(() => Date.now());
  const [occupancy, setOccupancy] = useState<OccupancyDay[] | null>(null);

  useEffect(() => {
    Promise.all([reportsApi.dashboard(), notesApi.list(), agendaApi.list(toDay(new Date()))]).then(
      ([d, n, a]) => {
        setData(d);
        setNotes(n);
        setToday(a);
      },
      (e) => setError(friendly(e)),
    );
  }, []);
  useEffect(() => {
    if (!creche) return;
    const from = toDay(new Date());
    agendaApi.list(from, 7).then(
      (items) => setOccupancy(occupancyByDay(items, from)),
      () => setOccupancy(null),
    );
  }, [creche]);
  useEffect(() => {
    if (!creche) return;
    clinicApi.due(30).then(setDue, () => setDue(null));
  }, [creche]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  /** PET-82: a saudação é montada numa string só, com espaço depois da vírgula (nunca "Bom dia,Ana"). */
  const firstName = me?.user.name.split(" ")[0] ?? "";
  const saudacao = `${greeting}, ${firstName}`;
  const open = today?.filter((a) => a.status !== "cancelado") ?? [];
  const upcoming = open.filter(
    (a) => new Date(a.endsAt).getTime() >= now && a.status !== "concluido" && a.status !== "faltou",
  );
  const inShop = open.filter((a) => a.status === "em_atendimento" || a.status === "pronto").length;
  const overdue = due?.filter((d) => d.overdue).length;

  async function addNote(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    try {
      const created = await notesApi.create(value, priority);
      setNotes((all) =>
        [created, ...all].sort(
          (a, b) =>
            Number(a.done) - Number(b.done) ||
            NOTE_PRIORITIES.indexOf(a.priority) - NOTE_PRIORITIES.indexOf(b.priority),
        ),
      );
    } catch (err) {
      toast(friendly(err), "error");
    }
  }
  async function toggle(n: Note) {
    setNotes((all) => all.map((x) => (x.id === n.id ? { ...x, done: !x.done } : x)));
    try {
      await notesApi.update(n.id, { done: !n.done });
    } catch (err) {
      setNotes((all) => all.map((x) => (x.id === n.id ? n : x)));
      toast(friendly(err), "error");
    }
  }
  async function remove(n: Note) {
    setNotes((all) => all.filter((x) => x.id !== n.id));
    try {
      await notesApi.remove(n.id);
    } catch (err) {
      toast(friendly(err), "error");
    }
  }

  const revenueChart = (
    <section className="card panel chart-panel rise" style={{ ["--i" as string]: 4 }}>
      <header>
        <h3>Receita dos últimos 14 dias</h3>
      </header>
      {data ? <BarChart points={data.last14Days} height={180} /> : <div className="skeleton" style={{ height: 230 }} />}
    </section>
  );
  const tutorNotice = (me?.user.role === "dono" || me?.user.role === "gerente") && <TutorNoticeCard />;

  return (
    <div className="dash">
      {creche ? (
        <PageHeader title={`${saudacao}!`} subtitle={LONG_DATE.format(new Date(now))} />
      ) : (
        <section className="hello rise">
          <h2>{saudacao}!</h2>
          <p className="muted">Este é o resumo de {me?.shop.name}.</p>
        </section>
      )}
      {error && <p className="error">{error}</p>}
      <GettingStarted />

      <div className="stats">
        {data && today ? (
          creche ? (
            /* PET-61: dois números, um de cada fonte. "Atendimentos hoje" vem da agenda e é o
               destaque; "Vacinas em dia" vem de /v1/vaccinations/due?days=30 e fica menor. O cartão
               de diárias e o de vagas esperam a tela que os entrega (PET-3, PET-4 e PET-5). */
            <>
              <StatCard
                lead
                index={0}
                icon="calendar"
                label="Atendimentos hoje"
                value={String(open.length)}
                hint={inShop ? `${inShop} na loja agora` : `${upcoming.length} ainda por vir`}
              />
              <StatCard
                index={1}
                icon="stethoscope"
                tone="ok"
                label="Vacinas em dia"
                value={due ? String(due.length) : "—"}
                hint={
                  due
                    ? overdue
                      ? `${overdue} ${overdue === 1 ? "vencida" : "vencidas"}`
                      : "nenhuma vencida"
                    : "próximos 30 dias"
                }
              />
            </>
          ) : (
            <>
              <StatCard
                index={0}
                icon="calendar"
                label="Atendimentos hoje"
                value={String(open.length)}
                hint={inShop ? `${inShop} na loja agora` : `${upcoming.length} ainda por vir`}
              />
              <StatCard
                index={1}
                icon="cart"
                tone="ok"
                label="Vendas hoje"
                value={kpiBrl(data.today.revenue)}
                hint={`${data.today.sales} ${data.today.sales === 1 ? "venda" : "vendas"}`}
              />
              <StatCard
                index={2}
                icon="chart"
                tone="info"
                label="Receita no mês"
                value={kpiBrl(data.month.revenue)}
                hint={`ticket médio ${brl(data.month.averageTicket)}`}
              />
              <StatCard
                index={3}
                icon="alert"
                tone="sun"
                label="Estoque baixo"
                value={String(data.lowStock.length)}
                hint={data.lowStock.length ? "produtos para repor" : "tudo em dia"}
              />
            </>
          )
        ) : (
          <Skeletons count={creche ? 2 : 4} height={142} />
        )}
      </div>

      <div className="grid">
        {creche && <OccupancyCard days={occupancy} />}
        {/* PET-207 (01b): ninguém em atendimento nem pronto, mas há atendimentos por vir hoje. A lista
            de esperados continua logo abaixo; sem nada por vir, vale "Agenda livre pelo resto do dia". */}
        {today && inShop === 0 && upcoming.length > 0 && (
          <section className="card panel rise estado-01b" data-testid="estado-01b" style={{ ["--i" as string]: 1 }}>
            <EmptyState
              icon="calendar"
              title="Nenhum pet chegou ainda"
              text="Quando o primeiro chegar, ele aparece aqui. Quem é esperado hoje está na lista de próximos atendimentos."
            >
              <Link className="btn sm" href="/app/agenda/">
                Abrir agenda
              </Link>
            </EmptyState>
          </section>
        )}
        <section className="card panel rise" style={{ ["--i" as string]: 2 }}>
          <header>
            <h3>Próximos atendimentos</h3>
            <Link className="btn sm quiet" href="/app/agenda/">
              Abrir agenda
            </Link>
          </header>
          {!today ? (
            <Skeletons count={3} height={56} />
          ) : upcoming.length ? (
            /* PET-90: no celular o item fica em 2 linhas: hora e nome do pet na primeira,
               tutor e serviço na segunda, status à direita; a quebra é só em fronteira de palavra. */
            <ul className="next-list">
              {upcoming.slice(0, 6).map((a) => (
                <li key={a.id} className={`st-${a.status}`}>
                  <span className="time num">{TIME.format(new Date(a.startsAt))}</span>
                  <div className="who">
                    <strong>{a.pet.name}</strong>
                    <small>
                      {a.client.name} · {a.service.name}
                      {a.employee ? ` · ${a.employee.name}` : ""}
                    </small>
                  </div>
                  <span className="badge gray">{LABELS.status[a.status]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="calendar" title="Agenda livre pelo resto do dia" text="Nenhum atendimento por vir hoje.">
              <Link className="btn sm" href="/app/agenda/?novo=1">
                Agendar
              </Link>
            </EmptyState>
          )}
        </section>

        <section className="card panel rise" style={{ ["--i" as string]: 3 }}>
          <header>
            <h3>Avisos da equipe</h3>
          </header>
          {/* PET-82: o campo em linha própria com a largura toda do cartão; embaixo, o seletor de
              prioridade com rótulo visível e o botão nomeado "+ Aviso". */}
          <form className="add-note" onSubmit={addNote}>
            <input
              className="input"
              maxLength={200}
              placeholder="Ex.: ligar para o fornecedor"
              aria-label="Novo aviso"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="add-note-row">
              <label className="add-note-priority">
                <span>Prioridade</span>
                <select
                  className="select"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Note["priority"])}
                >
                  {NOTE_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {LABELS.priority[p]}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn" type="submit">
                + Aviso
              </button>
            </div>
          </form>
          {notes.length ? (
            <ul className="notes">
              {notes.map((n) => (
                <li key={n.id} className={`${n.done ? "done " : ""}p-${n.priority}`}>
                  <label>
                    <input type="checkbox" checked={n.done} onChange={() => toggle(n)} />
                    <span>{n.text}</span>
                  </label>
                  {n.priority !== "normal" && !n.done && (
                    <span className={`badge ${n.priority === "urgente" ? "danger" : "warn"}`}>
                      {LABELS.priority[n.priority]}
                    </span>
                  )}
                  <button className="icon-btn" aria-label={`Apagar aviso: ${n.text}`} onClick={() => remove(n)}>
                    <Icon name="trash" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nenhum aviso. Anote o que a equipe não pode esquecer.</p>
          )}
          {/* PET-94: o "Ver mais" fica no rodapé do cartão de avisos, como botão de 40 px. */}
          {
            <div className="card-foot">
              <button type="button" className="btn ghost" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                {more ? "Ver menos" : "Ver mais"}
              </button>
            </div>
          }
        </section>

        {!creche && more && revenueChart}
        {!creche && more && tutorNotice}

        {/* PET-65: estoque é fora do escopo da V1 (critério 5): os blocos de produto saem do
            painel da creche, com a mesma trava !creche de receita e avisos. Estoque continua
            em /app/produtos/. */}
        {!creche && more && (
          <section className="card panel rise" style={{ ["--i" as string]: 5 }}>
            <header>
              <h3>Repor estoque</h3>
              <Link className="btn sm quiet" href="/app/produtos/?baixo=1">
                Ver todos
              </Link>
            </header>
            {data?.lowStock.length ? (
              <ul className="low">
                {data.lowStock.slice(0, 5).map((p) => (
                  <li key={p.id}>
                    <span className="name">{p.name}</span>
                    <span className={`badge ${p.stock === 0 ? "danger" : "warn"}`}>
                      {p.stock} / mín. {p.minStock}
                    </span>
                  </li>
                ))}
              </ul>
            ) : data ? (
              <EmptyState icon="check" title="Estoque em dia" text="Nenhum produto abaixo do mínimo." />
            ) : null}
          </section>
        )}

        {!creche && more && (
          <section className="card panel rise wide-panel" style={{ ["--i" as string]: 6 }}>
            <header>
              <h3>Últimas vendas</h3>
              <Link className="btn sm quiet" href="/app/vendas/">
                Ver todas
              </Link>
            </header>
            {data?.recentSales.length ? (
              <ul className="sales-list">
                {data.recentSales.map((s) => (
                  <li key={s.id}>
                    <Avatar name={s.client?.name ?? "Cliente avulso"} size={34} />
                    <div className="who">
                      <strong>{s.client?.name ?? "Cliente avulso"}</strong>
                      <small>
                        #{s.number} · {when(s.at)} · {LABELS.payment[s.payment]}
                      </small>
                    </div>
                    <strong className="num">{brl(s.total)}</strong>
                  </li>
                ))}
              </ul>
            ) : data ? (
              <EmptyState
                icon="cart"
                title="Nenhuma venda ainda"
                text="As vendas aparecem aqui assim que você fechar a primeira."
              >
                <Link className="btn sm" href="/app/vender/">
                  Fazer uma venda
                </Link>
              </EmptyState>
            ) : null}
          </section>
        )}
      </div>

      {creche && more && (
        <>
          {revenueChart}
          {tutorNotice}
        </>
      )}
    </div>
  );
}

/** Creche: painel novo do dono (PET-24). Outros tipos de loja ficam com o painel de sempre. */
export default function DashboardPage() {
  const layout = useLayout();
  return layout === "creche" ? (
    <Suspense>
      <HojeCreche />
    </Suspense>
  ) : (
    <DashboardClassic />
  );
}

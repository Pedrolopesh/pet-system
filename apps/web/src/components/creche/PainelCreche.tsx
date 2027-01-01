"use client";

import type { CrechePainel, DaySituation, PetListItem, Usage } from "@petsystem/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Skeletons } from "@/components/ui";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";

const LONG = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const ROW = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const NEXT = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(".,", ",").replace(".", "");
const dayText = (d: string, f: Intl.DateTimeFormat) => cap(f.format(new Date(`${d}T12:00:00Z`)));
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

const SITUATION: Record<DaySituation, { label: string; tone: "ok" | "danger" | "muted" | "info" }> = {
  aberta: { label: "Aberta", tone: "ok" },
  lotada: { label: "Creche lotada", tone: "danger" },
  fechada: { label: "Fechada", tone: "danger" },
  so_hotel: { label: "Só hotel", tone: "muted" },
};

/** Barra de uso: dourada, vermelha quando lotou. Sem limite cadastrado não há barra. */
function Meter({ usage, wide = false }: { usage: Usage; wide?: boolean }) {
  if (usage.limit === null) return null;
  const pct = usage.limit === 0 ? 0 : Math.min(100, Math.round((usage.used / usage.limit) * 100));
  return (
    <span className={`cr-meter${wide ? " wide" : ""}`} role="img" aria-label={`${usage.used} de ${usage.limit}`}>
      <span className={usage.used >= usage.limit ? "full" : ""} style={{ width: `${pct}%` }} />
    </span>
  );
}

const ofLimit = (u: Usage) => (u.limit === null ? `${u.used}` : `${u.used} de ${u.limit}`);
/** Valor do cartão com a unidade: "4 de 20 vagas" ou, sem limite cadastrado, "4 pets". */
const headline = (u: Usage) =>
  u.limit === null ? `${u.used} ${u.used === 1 ? "pet" : "pets"}` : `${ofLimit(u)} vagas`;

function Free({ usage, word, canSet }: { usage: Usage; word: string; canSet: boolean }) {
  if (usage.limit !== null) return <small>{`${Math.max(0, usage.limit - usage.used)} ${word} livres`}</small>;
  if (!canSet) return null;
  return (
    <Link href="/app/vagas-por-dia/" className="cr-set">
      Definir vagas
    </Link>
  );
}

/** Telas de destino dos atalhos do painel (PET-170): a 02 (rota) e a 04 (ficha) já estão publicadas. */
const ROTA_PUBLICADA = true;
const FICHA_PUBLICADA = true;

export function PainelCreche() {
  const { me, can } = useSession();
  const canSet = can("manageShop");
  const [data, setData] = useState<CrechePainel | null>(null);
  const [error, setError] = useState("");
  const [pets, setPets] = useState<PetListItem[]>([]);
  const [petsEstado, setPetsEstado] = useState<"carregando" | "ok" | "erro">("carregando");
  const [petEscolhido, setPetEscolhido] = useState("");

  useEffect(() => {
    crecheApi.painel().then(setData, (e) => setError(friendly(e)));
  }, []);

  useEffect(() => {
    let vivo = true;
    // A API pagina a lista de pets: busca todas as páginas para a escolha ter a creche inteira.
    (async () => {
      try {
        const todos: PetListItem[] = [];
        let page = 1;
        for (;;) {
          const lista = await crecheApi.pets("", "todos", page);
          todos.push(...lista.items);
          if (lista.items.length === 0 || todos.length >= lista.total || page >= 200) break;
          page += 1;
        }
        // Só pets com id válido entram na escolha: sem id, a ficha não tem para onde ir.
        const validos = todos.filter((p) => p.petId.trim() !== "");
        if (vivo) {
          setPets(validos);
          setPetsEstado("ok");
        }
      } catch {
        if (vivo) {
          setPets([]);
          setPetsEstado("erro");
        }
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const first = me?.user.name.split(" ")[0] ?? "";
  return (
    <div className="cr">
      <PageHeader
        title={`${greeting()}${first ? `, ${first}` : ""}`}
        subtitle={data ? dayText(data.today, LONG) : undefined}
      >
        <Link href="/app/agenda/" className="btn ghost">
          Avisar tutores
        </Link>
        <Link href="/app/agenda/" className="btn">
          Abrir calendário
        </Link>
      </PageHeader>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <Skeletons count={3} height={120} />}
      {data && (
        <>
          <section className="cr-kpis painel" aria-label="Hoje">
            <article className="cr-kpi">
              <p>Creche hoje</p>
              <strong>{headline(data.daycare)}</strong>
              <Meter usage={data.daycare} wide />
              <Free usage={data.daycare} word="vagas" canSet={canSet} />
            </article>
            <article className="cr-kpi">
              <p>Hotel hoje</p>
              <strong>{headline(data.boarding)}</strong>
              <Meter usage={data.boarding} wide />
              <Free usage={data.boarding} word="pernoites" canSet={canSet} />
            </article>
            <article className="cr-kpi">
              <p>Transporte hoje</p>
              <strong className={data.transport.available ? "ok" : "muted"}>
                {data.transport.available ? "Tem transporte" : "Sem transporte"}
              </strong>
              <small>
                {data.transport.available
                  ? `${data.transport.pets} ${data.transport.pets === 1 ? "pet" : "pets"} na van · ${ofLimit(data.transport.seats)} lugares`
                  : "Hoje a van não roda"}
              </small>
            </article>
            <article className="cr-kpi">
              <p>Próximo dia fechado</p>
              {data.nextClosed ? (
                <>
                  <strong className="danger">{dayText(data.nextClosed.day, NEXT)}</strong>
                  <small>{data.nextClosed.note || "Dia sem creche"}</small>
                </>
              ) : (
                <>
                  <strong className="muted">Nenhum</strong>
                  <small>Nos próximos 60 dias</small>
                </>
              )}
            </article>
          </section>

          <section className="cr-atalhos" aria-label="Atalhos">
            <article className="cr-atalho">
              <h3>Rota do dia</h3>
              <p>Paradas de ida e volta de hoje, na ordem da van.</p>
              {ROTA_PUBLICADA ? (
                <Link href="/app/rota/" className="btn">
                  Rota do dia
                </Link>
              ) : (
                <>
                  <button type="button" className="btn" disabled>
                    Rota do dia
                  </button>
                  <span className="cr-pill muted">em breve</span>
                </>
              )}
            </article>
            <article className="cr-atalho">
              <h3>Ficha do pet</h3>
              <p>Escolha um pet para abrir a ficha dele.</p>
              {FICHA_PUBLICADA && petsEstado === "ok" && pets.length > 0 ? (
                <>
                  <label className="field">
                    <span>Pet</span>
                    <select
                      className="select"
                      aria-label="Pet"
                      value={petEscolhido}
                      onChange={(e) => setPetEscolhido(e.target.value)}
                    >
                      <option value="">Escolha um pet</option>
                      {pets.map((p) => (
                        <option key={p.petId} value={p.petId}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {petEscolhido ? (
                    <Link href={`/app/clientes/ficha/?id=${petEscolhido}`} className="btn">
                      Ficha do pet
                    </Link>
                  ) : (
                    <>
                      <button type="button" className="btn" disabled>
                        Ficha do pet
                      </button>
                      <small>Escolha um pet acima.</small>
                    </>
                  )}
                </>
              ) : (
                <>
                  <button type="button" className="btn" disabled>
                    Ficha do pet
                  </button>
                  {!FICHA_PUBLICADA ? (
                    <span className="cr-pill muted">em breve</span>
                  ) : petsEstado === "carregando" ? (
                    <small>Carregando os pets…</small>
                  ) : petsEstado === "erro" ? (
                    <small role="alert">Não deu para carregar os pets. Atualize a página para tentar de novo.</small>
                  ) : (
                    <small>Nenhum pet cadastrado ainda.</small>
                  )}
                </>
              )}
            </article>
          </section>

          <div className="cr-cols">
            <section className="cr-card" aria-labelledby="cr-week">
              <header>
                <div>
                  <h3 id="cr-week">Próximos 7 dias</h3>
                  <p>Vagas ocupadas e transporte de cada dia</p>
                </div>
                <Link href="/app/agenda/" className="btn ghost">
                  Ver calendário
                </Link>
              </header>
              <div className="cr-table" role="table" aria-label="Próximos 7 dias">
                <div className="cr-row head" role="row">
                  <span>Dia</span>
                  <span>Creche</span>
                  <span>Hotel</span>
                  <span>Transporte</span>
                  <span>Situação</span>
                </div>
                {data.week.map((d) => {
                  const s = SITUATION[d.situation];
                  return (
                    <div className="cr-row" role="row" key={d.day}>
                      <strong>{dayText(d.day, ROW)}</strong>
                      <span className="cr-use">
                        {ofLimit(d.daycare)} <Meter usage={d.daycare} />
                      </span>
                      <span className="cr-use">
                        {ofLimit(d.boarding)} <Meter usage={d.boarding} />
                      </span>
                      <span>
                        <i className={`cr-pill ${d.transport ? "ok" : "muted"}`}>{d.transport ? "Tem" : "Não tem"}</i>
                      </span>
                      <span>
                        <i className={`cr-pill ${s.tone}`}>{s.label}</i>
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="cr-card" aria-labelledby="cr-todo">
              <header>
                <div>
                  <h3 id="cr-todo">Para resolver</h3>
                  <p>O que falta para o tutor pedir orçamento</p>
                </div>
              </header>
              {data.tasks.length === 0 ? (
                <p className="cr-empty">Nada pendente. Tudo pronto para os pedidos desta semana.</p>
              ) : (
                <ul className="cr-todo">
                  {data.tasks.map((t) => (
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
              )}
              {data.birthdays.length > 0 && (
                <p className="cr-note">
                  Hoje: {data.birthdays.length} {data.birthdays.length === 1 ? "pet faz" : "pets fazem"} aniversário.{" "}
                  {data.birthdays.join(", ")}.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

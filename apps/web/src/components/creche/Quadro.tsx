"use client";

import { TURMAS as TURMAS_ID, TURMA_LABEL, type Hoje, type HojePet } from "@petsystem/contracts";
import { useState } from "react";
import { Drawer } from "./Drawer";
import { TurmaFix } from "./TurmaFix";
import { CardServico, nomeAcessivel } from "@/components/CardServico";
import { GuideRail, PetPortrait, ServiceIcon, TurmaPlate, type ServiceKind, type Turma } from "@/components/design";
import { Icon } from "@/components/Icon";
import { toDay } from "@/lib/dates";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

/** Dia da semana e número ("Sex 25") a partir de AAAA-MM-DD. */
const SHORT = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", timeZone: "UTC" });
const dayLabel = (day: string) => {
  const t = SHORT.format(new Date(`${day}T12:00:00Z`)).replace(".", "");
  return t.charAt(0).toUpperCase() + t.slice(1).replace(",", "");
};
const fmtDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const serviceOf = (p: HojePet): ServiceKind =>
  p.line === "hospedagem" ? "hotel" : p.line === "banho" ? "banho" : "creche";

export type Column = "caminho" | "porta" | "casa" | "pronto" | "foi";

/** Hora da loja (a API manda p.time no fuso da loja): o fuso do aparelho não entra na conta. */
export const SHOP_TZ = "America/Sao_Paulo";
export const hhmmShop = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: SHOP_TZ });
const DOOR_MARGIN_MIN = 15;
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

/**
 * Quem está chegando: reserva de hoje, ainda sem entrada, com a hora combinada daqui a até
 * 15 minutos ou já passada. O sistema não tem "chegou na porta"; a hora é o que se sabe.
 * O resto continua em "A caminho". Em outro dia não há porta.
 */
export function splitArrivals(data: Hoje): { caminho: HojePet[]; porta: HojePet[] } {
  if (data.isToday === false) return { caminho: data.arrivals, porta: [] };
  const limit = toMin(hhmmShop(data.now)) + DOOR_MARGIN_MIN;
  const porta = data.arrivals.filter((p) => /^\d{2}:\d{2}$/.test(p.time) && toMin(p.time) <= limit);
  return { caminho: data.arrivals.filter((p) => !porta.includes(p)), porta };
}

/** A ação do passo direto na etiqueta, por coluna (a coluna "Já foi" não tem ação). */
const STEP: Partial<Record<Column, string>> = { caminho: "Dar entrada", casa: "Marcar pronto", pronto: "Dar saída" };

/** O fecho abre quando falta algo na ficha: vacina vencida ou sem termo. */
const alertOf = (p: HojePet, col: Column) =>
  (p.vaccine.state === "vencida" || !p.termSignedOn) && (col === "caminho" || col === "casa");

/** Texto da linha de situação da etiqueta, sempre com o motivo escrito (nunca só cor). */
function lineOf(p: HojePet, col: Column): string {
  return baseLine(p, col);
}

/** O banho do dia é outro aviso: vai num selo neutro à parte, nunca dentro do selo de alerta. */
const bathNote = (p: HojePet): string | undefined => (p.bath ? `Banho ${p.bath.replace(":", "h")}` : undefined);

function baseLine(p: HojePet, col: Column): string {
  if (col === "caminho" || col === "casa") {
    if (p.vaccine.state === "vencida") return "Vacina vencida";
    if (!p.termSignedOn) return "falta termo";
    return col === "caminho" ? `chega ${p.time}` : `chegou ${p.arrivedAt ?? p.time}`;
  }
  if (col === "pronto") return `pronto ${p.readyAt ?? ""}`.trim();
  return p.departedAt ? `saiu às ${p.departedAt}` : "saída sem horário";
}

/** O aviso já tem o rótulo "Alergia:"; o texto do cadastro ("Alergia a frango") não repete a palavra. */
export function allergyText(text: string): string {
  const rest = text.replace(/^\s*alergias?\s*(?:a|ao|à|aos|às|de|do|da)?\s*[:\-–]?\s*/i, "").trim();
  return rest || text.trim();
}

function Coluna({
  id,
  title,
  pets,
  selected,
  onSelect,
  onStep,
  empty,
  readOnly,
  active,
}: {
  id: Column;
  title: string;
  pets: HojePet[];
  selected: string | null;
  onSelect: (p: HojePet) => void;
  onStep: (p: HojePet, col: Column) => void;
  empty: string;
  readOnly: boolean;
  active: boolean;
}) {
  // Creche por turma (PET-120), com "Sem turma" para quem ainda não tem porte; depois hotel e só banho.
  const creche = pets.filter((p) => p.line === "creche");
  const groups: { key: string; service: ServiceKind; label: Turma | "Hotel" | "Banho" | "Sem turma"; items: HojePet[] }[] = [
    ...TURMAS_ID.map((t) => ({
      key: t,
      service: "creche" as ServiceKind,
      label: TURMA_LABEL[t] as Turma,
      items: creche.filter((p) => p.turma === t),
    })),
    { key: "hotel", service: "hotel", label: "Hotel", items: pets.filter((p) => p.line === "hospedagem") },
    { key: "banho", service: "banho", label: "Banho", items: pets.filter((p) => p.line === "banho") },
    // No fim da coluna; sem nenhuma turma em uso ela nem ganha placa (não agrupa nada).
    { key: "sem", service: "creche", label: "Sem turma", items: creche.filter((p) => !p.turma) },
  ];
  const turmasEmUso = creche.some((p) => p.turma);
  return (
    <section className={`quadro-col col-${id}${active ? " is-active" : ""}`} aria-labelledby={`q-${id}`}>
      <h2 id={`q-${id}`}>
        {title} <small>{pets.length}</small>
      </h2>
      {/* O trilho fica logo abaixo do título e as etiquetas pendem dele (desenho 01). */}
      <GuideRail />
      {pets.length === 0 ? (
        <p className="quadro-vazio">{empty}</p>
      ) : (
        groups
          .filter((g) => g.items.length)
          .map((g) => (
            <div key={g.key} className="quadro-grupo" style={{ ["--fita" as string]: `var(--svc-${g.service})` }}>
              {/* Só agrupa por porte com 2 pets ou mais; com um só, o porte vira texto no cartão. */}
              {(g.key !== "sem" || turmasEmUso) && g.items.length >= 2 && (
                <TurmaPlate turma={g.label} service={g.service} count={g.items.length} />
              )}
              <ul>
                {g.items.map((p) => (
                  <li key={p.appointmentId} className="quadro-card">
                    <CardServico
                      servico={g.service}
                      tamanho="coluna"
                      nome={p.petName}
                      {...(alertOf(p, id)
                        ? { aviso: { texto: lineOf(p, id), tom: p.vaccine.state === "vencida" ? ("erro" as const) : ("atencao" as const) } }
                        : { situacao: lineOf(p, id) })}
                      {...(bathNote(p) ? { nota: bathNote(p)!, ...(g.service !== "banho" ? { outro: "banho" as ServiceKind } : {}) } : {})}
                      selecionado={selected === p.appointmentId}
                      feito={id === "foi"}
                      abrirClasse="quadro-item"
                      abrirRotulo={nomeAcessivel(p.petName, g.service, lineOf(p, id))}
                      onAbrir={() => onSelect(p)}
                      retrato={<PetPortrait name={p.petName} id={p.petId} breed={p.breed} {...(p.species ? { species: p.species } : {})} size={40} />}
                    >
                      {STEP[id] && !readOnly && (
                        <button
                          type="button"
                          className="btn ghost quadro-passo"
                          aria-label={`${STEP[id]} · ${p.petName}`}
                          onClick={() => onStep(p, id)}
                        >
                          {STEP[id]}
                        </button>
                      )}
                    </CardServico>
                    {g.items.length < 2 && (g.key !== "sem" || turmasEmUso) && (
                      <small className="quadro-porte">{g.label}</small>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
      )}
    </section>
  );
}

/** A van do desenho 01: carroceria, janelas e rodas. */
function VanDesenho() {
  return (
    <svg className="van-desenho" width="132" height="84" viewBox="0 0 146 92" aria-hidden="true">
      <path d="M4 84 V16 Q4 6 14 6 H98 Q104 6 107 11 L124 42 L138 49 Q142 51 142 56 V84 Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2.4" strokeLinejoin="round" />
      <rect x="14" y="18" width="74" height="34" rx="4" fill="#a9c6cb" stroke="var(--ink)" strokeWidth="2.4" />
      <path d="M97 18 H100 L112 42 H97 Z" fill="#a9c6cb" stroke="var(--ink)" strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="30" cy="84" r="9" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2.4" />
      <circle cx="112" cy="84" r="9" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2.4" />
    </svg>
  );
}

/** Ficha do pet ao lado do quadro: o que já existe no cadastro, pertences, termo e as ações do passo. */
function Ficha({
  pet,
  col,
  onEntry,
  onExit,
  onChanged,
  readOnly = false,
}: {
  pet: HojePet;
  col: Column;
  readOnly?: boolean;
  onEntry: (petId: string, appointmentId?: string) => void;
  onExit: (appointmentId: string) => void;
  onChanged: (msg: string) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [termDay, setTermDay] = useState("");
  const [termOpen, setTermOpen] = useState(false);
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      onChanged(msg);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const vac = pet.vaccine;
  const vacOk = vac.state === "em_dia";
  const today = toDay(new Date());
  const termFuture = !!termDay && termDay > today;
  return (
    <aside className="quadro-ficha" aria-label={`Ficha de ${pet.petName}`}>
      <CardServico
        servico={serviceOf(pet)}
        tamanho="gaveta"
        nome={pet.petName}
        retrato={<PetPortrait name={pet.petName} id={pet.petId} breed={pet.breed} {...(pet.species ? { species: pet.species } : {})} size={84} />}
      >
        <div className="quadro-ficha-corpo">
          <p>{[pet.breed || "Sem raça", pet.ageText].filter(Boolean).join(", ")}</p>
          <p>
            Tutor: {pet.tutorName}
            {pet.tutorPhone ? `, ${pet.tutorPhone}` : ""}
          </p>
      {!readOnly && (col === "caminho" || col === "porta") && (
        <button type="button" className="btn quadro-btn" onClick={() => onEntry(pet.petId, pet.appointmentId)}>
          Dar entrada
        </button>
      )}
      <ul className="quadro-ficha-lista">
        <li>
          <Icon name={vacOk ? "check" : "alert"} size={16} />
          <span>{vacOk ? "Vacinas em dia" : vac.label}</span>
          {vac.dueDay && vacOk && <small>{`até ${fmtDate(vac.dueDay)}`}</small>}
          {/* A etiqueta já diz "Antirrábica vencida": o nome da vacina só aparece se ela não disser. */}
          {!vacOk && vac.vaccine && !vac.label.toLowerCase().includes(vac.vaccine.toLowerCase()) && <small>{vac.vaccine}</small>}
        </li>
        <li>
          <Icon name={pet.termSignedOn ? "check" : "alert"} size={16} />
          <span className="quadro-termo-rotulo">{pet.termSignedOn ? "Termo assinado" : "Termo sem assinatura"}</span>
          {pet.termSignedOn ? (
            <>
              <small>{`em ${fmtDate(pet.termSignedOn)}`}</small>
              {!readOnly && !termOpen && (
                <button type="button" className="btn ghost sm quadro-termo-abrir" onClick={() => { setTermDay(pet.termSignedOn!); setTermOpen(true); }}>
                  Corrigir data
                </button>
              )}
            </>
          ) : (
            !readOnly &&
            !termOpen && (
              <button type="button" className="btn ghost sm quadro-termo-abrir" onClick={() => setTermOpen(true)}>
                Registrar data
              </button>
            )
          )}
          {!readOnly && termOpen && (
            <span className="quadro-termo-linha">
              <input
                className="input"
                type="date"
                aria-label="Termo assinado em"
                max={today}
                value={termDay}
                onChange={(e) => setTermDay(e.target.value)}
              />
              <button
                type="button"
                className="btn ghost quadro-btn"
                disabled={busy || !termDay || termFuture}
                onClick={() => run(() => crecheApi.setTerm(pet.petId, termDay), "Termo registrado.")}
              >
                {pet.termSignedOn ? "Corrigir termo" : "Registrar termo"}
              </button>
            </span>
          )}
          {termFuture && (
            <small className="cr-error" role="alert">
              Essa data ainda não chegou. Escolha hoje ou um dia já passado.
            </small>
          )}
        </li>
        <li>
          <Icon name={pet.belongings ? "check" : "clock"} size={16} />
          <span>Pertences</span>
          <small>{pet.belongings || (col === "caminho" ? "anote na entrada" : "nenhum anotado")}</small>
        </li>
      </ul>
      {pet.line !== "banho" && (
        <TurmaFix
          key={`${pet.petId}-${pet.turma}-${pet.weightKg}-${pet.size}`}
          petId={pet.petId}
          petName={pet.petName}
          turma={pet.turma}
          weightKg={pet.weightKg}
          currentSize={pet.size}
          readOnly={readOnly}
          onChanged={onChanged}
        />
      )}
      {pet.allergies && (
        <p className="quadro-aviso" role="note">
          <Icon name="alert" size={16} /> Alergia: {allergyText(pet.allergies)}
        </p>
      )}
      {pet.notes && <p className="quadro-obs">Observações: {pet.notes}</p>}
      {pet.vaccineOverride && <p className="quadro-obs">Entrou com vacina vencida: {pet.vaccineOverride}</p>}
      <p className="quadro-horas">
        {[
          pet.arrivedAt && `Entrada ${pet.arrivedAt}`,
          pet.readyAt && `Pronto ${pet.readyAt}`,
          pet.departedAt && `Saída ${pet.departedAt}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {!readOnly && col === "casa" && (
        <>
          <button
            type="button"
            className="btn quadro-btn"
            disabled={busy}
            onClick={() => run(() => crecheApi.ready(pet.appointmentId), `${pet.petName} está pronto para sair.`)}
          >
            Marcar pronto para sair
          </button>
          <button type="button" className="btn ghost quadro-btn" onClick={() => onExit(pet.appointmentId)}>
            Dar saída
          </button>
          {!pet.carriedOver && (
            <button
              type="button"
              className="quadro-desfazer quadro-btn"
              disabled={busy}
              onClick={() => run(() => crecheApi.undo(pet.appointmentId, "entrada"), "Entrada desfeita.")}
            >
              Desfazer entrada
            </button>
          )}
        </>
      )}
      {!readOnly && col === "pronto" && (
        <>
          <button type="button" className="btn quadro-btn" onClick={() => onExit(pet.appointmentId)}>
            Dar saída
          </button>
          <button
            type="button"
            className="quadro-desfazer quadro-btn"
            disabled={busy}
            onClick={() => run(() => crecheApi.undo(pet.appointmentId, "pronto"), "Voltou para a casa.")}
          >
            Desfazer pronto
          </button>
        </>
      )}
      {!readOnly && col === "foi" && (
        <button
          type="button"
          className="quadro-desfazer quadro-btn"
          disabled={busy}
          onClick={() => run(() => crecheApi.undo(pet.appointmentId, "saida"), "Saída desfeita.")}
        >
          Desfazer saída
        </button>
      )}
        </div>
      </CardServico>
    </aside>
  );
}

export function Quadro({
  data,
  onEntry,
  onExit,
  onChanged,
}: {
  data: Hoje;
  onEntry: (petId: string, appointmentId?: string) => void;
  onExit: (appointmentId: string) => void;
  onChanged: (msg: string) => void;
}) {
  const toast = useToast();
  const [picked, setSel] = useState<string | null>(null);
  const { caminho, porta } = splitArrivals(data);
  // Celular: uma coluna por vez, começando pela primeira com pets: na porta, a caminho ou na casa.
  const [chosenTab, setTab] = useState<Column | null>(null);
  const tab: Column =
    chosenTab ??
    (porta.length > 0 ? "porta" : caminho.length > 0 ? "caminho" : data.present.length > 0 ? "casa" : "caminho");
  const sel = picked;
  const step = (p: HojePet, col: Column) => {
    if (col === "caminho") onEntry(p.petId, p.appointmentId);
    else if (col === "pronto") onExit(p.appointmentId);
    else
      crecheApi.ready(p.appointmentId).then(
        () => onChanged(`${p.petName} está pronto para sair.`),
        (e) => toast(friendly(e), "error"),
      );
  };
  const cols: { id: Column; title: string; pets: HojePet[]; empty: string }[] = [
    { id: "caminho", title: "A caminho", pets: caminho, empty: "Ninguém a caminho." },
    { id: "casa", title: "Na casa", pets: data.present, empty: "Ninguém na casa agora." },
    { id: "pronto", title: "Pronto para sair", pets: data.ready, empty: "Ninguém pronto para sair." },
    { id: "foi", title: "Já foi", pets: data.departed, empty: "Ninguém saiu ainda." },
  ];
  let current: { pet: HojePet; col: Column } | null = null;
  for (const c of cols) {
    const pet = c.pets.find((p) => p.appointmentId === sel);
    if (pet) current = { pet, col: c.id };
  }
  const van = data.van ?? null;
  const tabs: { id: Column; title: string; n: number }[] = [
    // Mesma ordem do caminho do pet nos dois tamanhos: a caminho, na porta, na casa, pronto, já foi.
    ...cols.slice(0, 1).map((c) => ({ id: c.id, title: c.title, n: c.pets.length })),
    { id: "porta" as Column, title: "Na porta", n: porta.length },
    ...cols.slice(1).map((c) => ({ id: c.id, title: c.title, n: c.pets.length })),
  ];
  const closeAnd = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    setSel(null);
    fn(...a);
  };
  // Em outro dia o quadro só mostra: entrada, pronto, saída e desfazer valem para o dia de hoje.
  const readOnly = data.isToday === false;
  return (
    <>
      <div className="quadro-abas" role="tablist" aria-label="Colunas do quadro">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`quadro-aba${tab === t.id ? " on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.title} · {t.n}
          </button>
        ))}
      </div>
      <div
        className="quadro"
        data-testid="quadro"
        style={{
          // A coluna "Na porta agora" (com a van) é a segunda na tela, depois de "A caminho".
          ["--colunas" as string]: [
            ...cols.slice(0, 1),
            null,
            ...cols.slice(1),
          ]
            .map((c) => (c === null ? "minmax(280px, 1.3fr)" : c.pets.length ? "minmax(232px, 1fr)" : "minmax(200px, 0.6fr)"))
            .join(" "),
        }}
      >
        {cols.map((c) => (
          <Coluna
            key={c.id}
            id={c.id}
            title={c.title}
            pets={c.pets}
            empty={c.empty}
            selected={sel}
            onSelect={(p) => setSel(p.appointmentId)}
            onStep={step}
            readOnly={readOnly}
            active={tab === c.id}
          />
        ))}
        <div className={`quadro-lado${tab === "porta" ? " is-active" : ""}`}>
          <section className="quadro-col quadro-porta" aria-labelledby="q-porta">
            <h2 id="q-porta">
              Na porta agora <small>{porta.length}</small>
            </h2>
            <GuideRail />
            {porta.length === 0 ? (
              <p className="quadro-vazio">Ninguém chegando agora.</p>
            ) : (
              porta.map((p) => (
                <Ficha key={p.appointmentId} pet={p} col="porta" readOnly={readOnly} onEntry={onEntry} onExit={onExit} onChanged={onChanged} />
              ))
            )}
          </section>
          {van && (
            <section className="quadro-van" aria-labelledby="q-van">
              <VanDesenho />
              <div>
                <h3 id="q-van">Van do dia</h3>
                <p>
                  {van.pets} {van.pets === 1 ? "pet" : "pets"}
                  {van.seats !== null ? ` de ${van.seats} lugares` : ""}
                </p>
                {van.names.length > 0 && <p>{van.names.join(", ")}</p>}
              </div>
            </section>
          )}
        </div>
      </div>
      {/* A ficha abre em painel ao tocar numa etiqueta; sem seleção não há nada na tela. */}
      <Drawer open={!!current} title="Ficha do pet" onClose={() => setSel(null)}>
        {current && (
          <Ficha
            key={current.pet.appointmentId + current.col}
            pet={current.pet}
            col={current.col}
            readOnly={readOnly}
            onEntry={closeAnd(onEntry)}
            onExit={closeAnd(onExit)}
            onChanged={closeAnd(onChanged)}
          />
        )}
      </Drawer>
      <div className="quadro-baixo">
        {data.nextDays.length > 0 && (
        <section aria-labelledby="q-prox">
          <h2 id="q-prox">Próximos dias</h2>
          <ul className="quadro-dias">
            {data.nextDays.map((d) => (
              <li key={d.day}>
                <strong>{dayLabel(d.day)}</strong>
                <span className="quadro-dia-linha">
                  <ServiceIcon service="creche" size={16} />
                  {d.closed ? "Creche fechada" : `${d.daycare.used} na creche`}
                </span>
                <span className="quadro-dia-linha">
                  <ServiceIcon service="hotel" size={16} />
                  {d.boarding.limit === 0 ? "Hotel fechado" : `${d.boarding.used} no hotel`}
                </span>
                <span className="quadro-dia-linha">
                  <ServiceIcon service="banho" size={16} />
                  {d.baths === 0 ? "Sem banho" : `${d.baths} ${d.baths === 1 ? "banho" : "banhos"}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
        )}
        <section aria-labelledby="q-vac">
          <h2 id="q-vac">Vacinas para renovar</h2>
          {data.vaccinesToRenew.total === 0 ? (
            <p>Nenhuma vacina vencida ou perto de vencer.</p>
          ) : (
            <>
              <p>
                {data.vaccinesToRenew.total} {data.vaccinesToRenew.total === 1 ? "pet" : "pets"}
                {data.vaccinesToRenew.items?.length
                  ? ":"
                  : data.vaccinesToRenew.names.length
                    ? `, entre eles ${data.vaccinesToRenew.names.join(", ")}`
                    : ""}
                {data.vaccinesToRenew.items?.length ? "" : "."}
              </p>
              {!!data.vaccinesToRenew.items?.length && (
                <ul className="quadro-renovar">
                  {data.vaccinesToRenew.items.map((i) => (
                    <li key={i.name}>
                      <strong>{i.name}</strong> · {i.text}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <a className="quadro-link" href="/app/vacinas/">
            Avisar os tutores
          </a>
        </section>
      </div>
    </>
  );
}

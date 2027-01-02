"use client";

import { TURMAS as TURMAS_ID, TURMA_LABEL, shortVaccineName, type Hoje, type HojePet } from "@petsystem/contracts";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Folha } from "./Folha";
import Link from "next/link";
import { TurmaFix } from "./TurmaFix";
import { CardServico, nomeAcessivel, type AvisoCard } from "@/components/CardServico";
import { GuideRail, PetPortrait, SERVICE_LABEL, ServiceIcon, TurmaPlate, type ServiceKind, type Turma } from "@/components/design";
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

/** "Seg 28" → ["Seg", "28"] para o cartão de dia (data à esquerda, etiquetas à direita). */
const splitDayLabel = (day: string): [string, string] => {
  const parts = dayLabel(day).split(" ");
  return parts.length > 1 ? [parts[0]!, parts.slice(1).join(" ")] : ["", parts[0] ?? ""];
};

/** Prazo da etiqueta de vacina: "V10 venceu há 14 dias", "Raiva vence em 6 dias". */
function prazoVacina(i: { vaccine: string | null; state: string; days: number | null; text: string }): string {
  if (i.days === null) return i.text;
  const rel =
    i.state === "vencida"
      ? i.days === -1
        ? "ontem"
        : `há ${-i.days} dias`
      : i.days === 0
        ? "hoje"
        : i.days === 1
          ? "amanhã"
          : `em ${i.days} dias`;
  return i.vaccine ? `${shortVaccineName(i.vaccine)} ${i.state === "vencida" ? "venceu" : "vence"} ${rel}` : i.text;
}
const serviceOf = (p: HojePet): ServiceKind =>
  p.line === "hospedagem" ? "hotel" : p.line === "banho" ? "banho" : "creche";

/** Computador (A3 02): a partir daqui a ficha fica fixa na coluna da direita, em vez de abrir em folha. */
export const DESKTOP_QUERY = "(min-width: 1101px)";
function useDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
      const m = window.matchMedia(DESKTOP_QUERY);
      m.addEventListener?.("change", cb);
      return () => m.removeEventListener?.("change", cb);
    },
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/** Rótulo do dia no computador: "5 na creche", "Creche fechada", "Sem banho" (A3 02). */
export function rotuloDia(s: ServiceKind, vazio: boolean, n: number): string {
  if (s === "creche") return vazio ? "Creche fechada" : `${n} na creche`;
  if (s === "hotel") return vazio ? "Hotel fechado" : `${n} no hotel`;
  return n === 0 ? "Sem banho" : `${n} ${n === 1 ? "banho" : "banhos"}`;
}

export type Column ="caminho" | "porta" | "casa" | "pronto" | "foi";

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

/**
 * Etiqueta de aviso do cartão, sempre com o que houve: quem ficou desde ontem diz isso (e o botão do
 * cartão dá o próximo passo); vacina vencida e termo ficam como antes.
 */
function avisoDe(p: HojePet, col: Column): AvisoCard | null {
  if (col === "casa" && p.carriedOver) return { texto: baseLine(p, col), tom: "atencao" };
  if (!alertOf(p, col)) return null;
  const texto = lineOf(p, col);
  // "falta termo" é curto: fica numa linha só (PET-243); se não couber ao lado do nome, o cartão já o põe embaixo.
  return { texto, tom: p.vaccine.state === "vencida" ? "erro" : "atencao", ...(texto === "falta termo" ? { umaLinha: true } : {}) };
}

/** Texto da linha de situação da etiqueta, sempre com o motivo escrito (nunca só cor). */
function lineOf(p: HojePet, col: Column): string {
  return baseLine(p, col);
}

/** O banho do dia é outro aviso: vai num selo neutro à parte, nunca dentro do selo de alerta. */
const bathNote = (p: HojePet): string | undefined => (p.bath ? `Banho ${p.bath.replace(":", "h")}` : undefined);

/**
 * Selo neutro do cartão: o banho do dia e, desde o PET-181, as marcas da entrada ("Sem reserva" e
 * "Sem saldo"). Nomes curtos que cabem inteiros na menor largura.
 */
function notaProps(p: HojePet, servico: ServiceKind): { nota?: string; outro?: ServiceKind } {
  const partes = [bathNote(p), p.noReservation ? "Sem reserva" : undefined, p.noBalance ? "Sem saldo" : undefined].filter(
    (t): t is string => !!t,
  );
  if (!partes.length) return {};
  return { nota: partes.join(" · "), ...(p.bath && servico !== "banho" ? { outro: "banho" as ServiceKind } : {}) };
}

/** Telefone só com dígitos vira (48) 99111-8785; o que não tiver 10 ou 11 dígitos fica como veio. */
export function fmtFone(v: string): string {
  const d = v.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return v;
}

/**
 * PET-283: a hora de chegada vem só de Appointment.arrivedAt (HojePet.arrivedAt). A hora combinada
 * (`time`) é a previsão e nunca aparece como "chegou": sem entrada registrada, não há hora de chegada.
 */
export const chegadaDe = (p: Pick<HojePet, "arrivedAt">): string | null => p.arrivedAt || null;
export const chegouEm = (p: Pick<HojePet, "arrivedAt">): string => {
  const h = chegadaDe(p);
  return h ? `chegou ${h}` : "na casa";
};

export function baseLine(p: HojePet, col: Column): string {
  if (col === "caminho" || col === "casa") {
    // Virada do dia: segue na casa até alguém registrar a saída; o aviso leva ao botão de saída.
    if (col === "casa" && p.carriedOver) return `Desde ontem${p.arrivedAt ? `, ${p.arrivedAt}` : ""}`;
    // Nome curto da vacina ("V10 vencida"); sem o nome, o aviso genérico.
    if (p.vaccine.state === "vencida") return p.vaccine.vaccine ? `${shortVaccineName(p.vaccine.vaccine)} vencida` : "Vacina vencida";
    if (!p.termSignedOn) return "falta termo";
    return col === "caminho" ? `chega ${p.time}` : chegouEm(p);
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
    <section className={`quadro-col col-${id}${active ? " is-active" : ""}${pets.length === 0 ? " is-vazia" : ""}`} aria-labelledby={`q-${id}`}>
      <h2 id={`q-${id}`}>
        {title} <small>{pets.length}</small>
      </h2>
      {/* O trilho fica logo abaixo do título e as etiquetas pendem dele (desenho 01). */}
      <GuideRail />
      {pets.length === 0 ? (
        <p className="quadro-vazio">{empty}</p>
      ) : id === "foi" ? (
        // Já foi é uma linha do tempo (A3 02): ponto na cor do serviço, nome e "Serviço, hora".
        <ol className="quadro-linha-tempo">
          {pets.map((p) => {
            const s = serviceOf(p);
            return (
              <li key={p.appointmentId} className={`quadro-linha-item svc-${s}`}>
                <button
                  type="button"
                  className={`quadro-item quadro-linha-botao${selected === p.appointmentId ? " selecionado" : ""}`}
                  aria-label={nomeAcessivel(p.petName, s, lineOf(p, id))}
                  onClick={() => onSelect(p)}
                >
                  <span className="quadro-linha-ponto" aria-hidden="true">
                    <ServiceIcon service={s} size={16} />
                  </span>
                  <strong>{p.petName}</strong>
                  <small>{p.departedAt ? `${SERVICE_LABEL[s]}, ${p.departedAt}` : `${SERVICE_LABEL[s]}, saída sem horário`}</small>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        groups
          .filter((g) => g.items.length)
          .map((g, gi) => (
            <div key={g.key} className="quadro-grupo" style={{ ["--fita" as string]: `var(--svc-${g.service})` }}>
              {/* Só agrupa por porte com 2 pets ou mais; com um só, o porte vira texto no cartão. */}
              {/* O serviço aparece uma vez só, na faixa do cartão: placa de grupo só para porte dentro da creche. */}
              {g.service === "creche" && (g.key !== "sem" || turmasEmUso) && g.items.length >= 2 ? (
                <TurmaPlate turma={g.label} service={g.service} count={g.items.length} />
              ) : (
                // Primeiro grupo sem placa: reserva o mesmo espaço, para o topo dos cartões alinhar entre as colunas.
                gi === 0 && <span className="quadro-slot" aria-hidden="true" />
              )}
              <ul>
                {g.items.map((p) => (
                  <li key={p.appointmentId} className="quadro-card">
                    {/* Só agrupa por porte com 2 pets ou mais; com um só, o porte vira rótulo acima do cartão. */}
                    {g.service === "creche" && g.items.length < 2 && (g.key !== "sem" || turmasEmUso) && (
                      <small className="quadro-porte">{g.label}</small>
                    )}
                    <CardServico
                      servico={g.service}
                      tamanho="coluna"
                      nome={p.petName}
                      {...(avisoDe(p, id) ? { aviso: avisoDe(p, id)! } : { situacao: lineOf(p, id) })}
                      {...notaProps(p, g.service)}
                      selecionado={selected === p.appointmentId}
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
                  </li>
                ))}
              </ul>
            </div>
          ))
      )}
    </section>
  );
}

/** Aviso de vacinas: ícone, etiqueta com o total na cor de alerta e os pets citados com a ilustração. */
type PetCitado = { petId?: string; name: string; species?: string | null; breed?: string | null };
function VacinasAviso({ total, alerta, pets, className = "" }: { total: number; alerta: boolean; pets: PetCitado[]; className?: string }) {
  return (
    <div className={`quadro-vac-aviso ${className}`.trim()}>
      <p className="quadro-vac-topo">
        <Icon name="syringe" size={22} />
        <span className={`vacina-etiqueta ${alerta ? "erro" : "atencao"}`}>
          <Icon name="alert" size={14} />
          {total} vencendo
        </span>
      </p>
      {pets.length > 0 && (
        <ul className="quadro-vac-pets" aria-label="Pets com vacina para renovar">
          {pets.map((p) => {
            const conteudo = (
              <>
                <PetPortrait name={p.name} id={p.petId ?? p.name} breed={p.breed ?? ""} {...(p.species ? { species: p.species as never } : {})} size={28} />
                {p.name}
              </>
            );
            return (
              <li key={p.petId ?? p.name}>
                {p.petId ? (
                  <Link className="quadro-vac-pet" href={`/app/clientes/ficha/?id=${p.petId}`}>
                    {conteudo}
                  </Link>
                ) : (
                  <span className="quadro-vac-pet">{conteudo}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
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

/** Avisos da ficha em etiqueta, na ordem erro, atenção, sucesso (ESTILO-A4, seção 4). */
type AvisoFicha = { tom: "erro" | "atencao" | "sucesso"; texto: string; alvo: string };

function avisosDoPet(pet: HojePet): AvisoFicha[] {
  const erro: AvisoFicha[] = [];
  const atencao: AvisoFicha[] = [];
  const sucesso: AvisoFicha[] = [];
  const vac = pet.vaccine;
  if (vac.state === "vencida") {
    erro.push({
      tom: "erro",
      texto: vac.vaccine ? `${shortVaccineName(vac.vaccine)} vencida` : "Vacina vencida",
      alvo: "ficha-saude",
    });
  } else if (vac.state === "vence_em_breve") {
    atencao.push({ tom: "atencao", texto: vac.label, alvo: "ficha-saude" });
  } else if (vac.state === "em_dia") {
    sucesso.push({ tom: "sucesso", texto: "Vacinas em dia", alvo: "ficha-saude" });
  }
  if (!pet.termSignedOn) atencao.push({ tom: "atencao", texto: "Falta o termo", alvo: "ficha-saude" });
  if (pet.noReservation) atencao.push({ tom: "atencao", texto: "Sem reserva", alvo: "ficha-obs" });
  if (pet.noBalance) atencao.push({ tom: "atencao", texto: "Sem saldo", alvo: "ficha-obs" });
  if (pet.allergies) atencao.push({ tom: "atencao", texto: `Alergia a ${allergyText(pet.allergies)}`, alvo: "ficha-obs" });
  if (pet.termSignedOn) sucesso.push({ tom: "sucesso", texto: "Termo assinado", alvo: "ficha-saude" });
  return [...erro, ...atencao, ...sucesso];
}

/** Linha de situação da faixa da folha, só com o que a API manda. */
function subtituloDaEtapa(pet: HojePet, col: Column): string {
  if (col === "caminho") return `A caminho, chega ${pet.time}`;
  if (col === "porta") return pet.arrivedAt ? `Na porta, chegou ${pet.arrivedAt}` : `Na porta, chega ${pet.time}`;
  if (col === "casa") return "Na casa";
  if (col === "pronto") return "Pronto para sair";
  return "Já foi";
}

/** Rodapé da folha conforme a etapa (ESTILO-A4, seção 4): até dois botões. */
function rodapeDaEtapa(
  pet: HojePet,
  col: Column,
  acoes: { onEntry: (petId: string, appointmentId?: string) => void; onExit: (appointmentId: string) => void; onPronta: () => void },
): ReactNode {
  if (col === "caminho" || col === "porta") {
    return (
      <>
        {pet.vaccine.state === "vencida" && (
          <Link className="btn" href={`/app/clientes/ficha/?id=${pet.petId}`}>
            Atualizar vacina
          </Link>
        )}
        <button
          type="button"
          className={pet.vaccine.state === "vencida" ? "btn ghost" : "btn"}
          onClick={() => acoes.onEntry(pet.petId, pet.appointmentId)}
        >
          Dar entrada
        </button>
      </>
    );
  }
  if (col === "casa") {
    return (
      <>
        <button type="button" className="btn" onClick={acoes.onPronta}>
          Pronta para sair
        </button>
        <button type="button" className="btn ghost" onClick={() => acoes.onExit(pet.appointmentId)}>
          Dar saída
        </button>
      </>
    );
  }
  if (col === "pronto") {
    return (
      <button type="button" className="btn" onClick={() => acoes.onExit(pet.appointmentId)}>
        Dar saída
      </button>
    );
  }
  return null;
}

/** Ficha do pet na folha: nome e retrato, avisos, atalhos, hoje, tutor, saúde e termo, turma, observações. */
function Ficha({
  pet,
  col,
  readOnly = false,
  onEntry,
  onExit,
  onChanged,
  onDirtyChange,
}: {
  pet: HojePet;
  col: Column;
  readOnly?: boolean;
  onEntry: (petId: string, appointmentId?: string) => void;
  onExit: (appointmentId: string) => void;
  onChanged: (msg: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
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
  const sujo = termOpen && termDay !== "";
  useEffect(() => {
    onDirtyChange?.(sujo);
  }, [sujo, onDirtyChange]);
  const avisos = avisosDoPet(pet);
  const atalhos: { rotulo: string; href: string; icone: "phone" | "chat" | "camera" | "syringe" }[] = [
    ...(pet.tutorPhone ? [{ rotulo: "Ligar", href: `tel:${pet.tutorPhone}`, icone: "phone" as const }] : []),
    { rotulo: "Mensagem", href: "/app/atendimento/", icone: "chat" },
    { rotulo: "Diário", href: "/app/diario/", icone: "camera" },
    { rotulo: "Vacinas", href: "/app/vacinas/", icone: "syringe" },
  ];
  const hoje: [string, string][] = [
    ["Chegada", chegadaDe(pet) ?? "sem horário"],
    ...(pet.readyAt ? ([["Pronto", pet.readyAt]] as [string, string][]) : []),
    ...(pet.departedAt ? ([["Saída", pet.departedAt]] as [string, string][]) : []),
    ["Pacote", pet.balance],
    ["Pertences", pet.belongings || (col === "caminho" ? "anote na entrada" : "nenhum anotado")],
    ...(pet.bath ? ([["Banho", `Banho ${pet.bath.replace(":", "h")}`]] as [string, string][]) : []),
  ];
  return (
    <aside className="quadro-ficha" aria-label={`Ficha de ${pet.petName}`}>
      <div className="quadro-ficha-corpo">
        <div className="ficha-pet">
          <PetPortrait name={pet.petName} id={pet.petId} breed={pet.breed} {...(pet.species ? { species: pet.species } : {})} size={84} />
          <div className="ficha-pet-txt">
            <h3>{pet.petName}</h3>
            <p>{[pet.breed || "Sem raça", pet.ageText].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        {avisos.length > 0 && (
          <ul className="ficha-avisos">
            {avisos.map((a, i) => (
              <li key={i}>
                <a className={`ficha-aviso ${a.tom}`} href={`#${a.alvo}`}>
                  <Icon name={a.tom === "erro" ? "close" : a.tom === "atencao" ? "alert" : "check"} size={16} />
                  {a.texto}
                </a>
              </li>
            ))}
          </ul>
        )}
        <ul className="ficha-atalhos">
          {atalhos.map((a) => (
            <li key={a.rotulo}>
              <a className="ficha-atalho" href={a.href} title={a.rotulo}>
                <Icon name={a.icone} size={20} />
                <span className="ficha-atalho-txt">{a.rotulo}</span>
              </a>
            </li>
          ))}
        </ul>
        <section className="ficha-secao" id="ficha-hoje" aria-labelledby="ficha-hoje-t">
          <h4 id="ficha-hoje-t">Hoje</h4>
          <dl className="ficha-resumo">
            {hoje.map(([rotulo, valor]) => (
              <div className="linha" key={rotulo}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="ficha-secao" id="ficha-tutor" aria-labelledby="ficha-tutor-t">
          <h4 id="ficha-tutor-t">Tutor</h4>
          <dl className="ficha-resumo">
            <div className="linha">
              <dt>Tutor</dt>
              <dd>{pet.tutorName}</dd>
            </div>
            {pet.tutorPhone && (
              <div className="linha">
                <dt>Telefone</dt>
                <dd>{fmtFone(pet.tutorPhone)}</dd>
              </div>
            )}
          </dl>
        </section>
        <section className="ficha-secao" id="ficha-saude" aria-labelledby="ficha-saude-t">
          <h4 id="ficha-saude-t">Saúde e termo</h4>
          <ul className="ficha-lista">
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
                    onClick={() =>
                      run(async () => {
                        await crecheApi.setTerm(pet.petId, termDay);
                        setTermOpen(false);
                      }, pet.termSignedOn ? "Data do termo corrigida." : "Termo registrado.")
                    }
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
          </ul>
          {pet.vaccineOverride && <p className="quadro-obs">Entrou com vacina vencida: {pet.vaccineOverride}</p>}
        </section>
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
        {(pet.allergies || pet.notes) && (
          <section className="ficha-secao" id="ficha-obs" aria-labelledby="ficha-obs-t">
            <h4 id="ficha-obs-t">Observações</h4>
            {pet.allergies && (
              <p className="quadro-obs">
                <Icon name="alert" size={16} /> Alergia: {allergyText(pet.allergies)}
              </p>
            )}
            {pet.notes && <p className="quadro-obs">Observações: {pet.notes}</p>}
          </section>
        )}
        {!readOnly && col === "casa" && !pet.carriedOver && (
          <button
            type="button"
            className="ficha-desfazer"
            disabled={busy}
            onClick={() => run(() => crecheApi.undo(pet.appointmentId, "entrada"), "Entrada desfeita.")}
          >
            Desfazer entrada
          </button>
        )}
        {!readOnly && col === "pronto" && (
          <button
            type="button"
            className="ficha-desfazer"
            disabled={busy}
            onClick={() => run(() => crecheApi.undo(pet.appointmentId, "pronto"), "Voltou para a casa.")}
          >
            Desfazer pronto
          </button>
        )}
        {!readOnly && col === "foi" && (
          <button
            type="button"
            className="ficha-desfazer"
            disabled={busy}
            onClick={() => run(() => crecheApi.undo(pet.appointmentId, "saida"), "Saída desfeita.")}
          >
            Desfazer saída
          </button>
        )}
        <Link className="ficha-cadastro" href={`/app/clientes/ficha/?id=${pet.petId}`}>
          Abrir cadastro completo
        </Link>
      </div>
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
  const [folhaSujo, setFolhaSujo] = useState(false);
  const [vacAll, setVacAll] = useState(false);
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
  if (!current) {
    const pet = porta.find((p) => p.appointmentId === sel);
    if (pet) current = { pet, col: "porta" };
  }
  const desktop = useDesktop();
  // Computador: a ficha fica sempre na coluna da direita; sem escolha, mostra o primeiro que está na porta.
  const dock: { pet: HojePet; col: Column } | null =
    desktop ? (current ?? (porta[0] ? { pet: porta[0], col: "porta" } : null)) : null;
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
  const acoesFicha = (pet: HojePet) => ({
    onEntry: closeAnd(onEntry),
    onExit: closeAnd(onExit),
    onPronta: () => {
      setSel(null);
      crecheApi.ready(pet.appointmentId).then(
        () => onChanged(`${pet.petName} está pronto para sair.`),
        (e) => toast(friendly(e), "error"),
      );
    },
  });
  const coluna = (c: (typeof cols)[number]) => (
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
  );
  const portaCol = (
    <div className={`quadro-lado${tab === "porta" ? " is-active" : ""}`}>
      <section className={`quadro-col quadro-porta${tab === "porta" ? " is-active" : ""}${porta.length === 0 ? " is-vazia" : ""}`} aria-labelledby="q-porta">
        <h2 id="q-porta">
          Na porta agora <small>{porta.length}</small>
        </h2>
        <GuideRail />
        {porta.length === 0 ? (
          <p className="quadro-vazio">Ninguém chegando agora.</p>
        ) : (
          <ul className="quadro-porta-lista">
            {porta.map((p) => {
              const aviso = avisoDe(p, "porta");
              return (
                <li key={p.appointmentId} className="quadro-card">
                  <CardServico
                    servico={serviceOf(p)}
                    tamanho="coluna"
                    nome={p.petName}
                    {...(aviso ? { aviso } : { situacao: lineOf(p, "porta") })}
                    {...notaProps(p, serviceOf(p))}
                    selecionado={sel === p.appointmentId}
                    abrirClasse="quadro-item"
                    abrirRotulo={nomeAcessivel(p.petName, serviceOf(p), lineOf(p, "porta"))}
                    onAbrir={() => setSel(p.appointmentId)}
                    retrato={<PetPortrait name={p.petName} id={p.petId} breed={p.breed} {...(p.species ? { species: p.species } : {})} size={40} />}
                  >
                    {!readOnly && (
                      <button
                        type="button"
                        className="btn ghost quadro-passo"
                        aria-label={`Dar entrada · ${p.petName}`}
                        onClick={() => onEntry(p.petId, p.appointmentId)}
                      >
                        Dar entrada
                      </button>
                    )}
                  </CardServico>
                </li>
              );
            })}
          </ul>
        )}
        {porta.length > 4 && (
          <p className="quadro-mais">Role a página para ver os outros {porta.length - 4} {porta.length - 4 === 1 ? "pet" : "pets"}.</p>
        )}
      </section>
    </div>
  );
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
          // Mesma ordem do celular: A caminho, Na porta, Na casa, Pronto para sair, Já foi; a ficha fixa vem depois.
          // PET-166: as cinco colunas têm a mesma largura, com pets ou vazias; só a ficha fixa é um pouco mais larga.
          ["--colunas" as string]: [
            cols[0]!.pets.length,
            porta.length,
            cols[1]!.pets.length,
            cols[2]!.pets.length,
            cols[3]!.pets.length,
            ...(dock ? [null] : []),
          ]
            .map((n) => (n === null ? "minmax(220px, 1fr)" : "minmax(128px, 1fr)"))
            .join(" "),
        }}
      >
        {coluna(cols[0]!)}
        {portaCol}
        {coluna(cols[1]!)}
        {/* Computador (A3 02): a van fica embaixo de "Pronto para sair" e "Já foi"; no celular ela segue a aba Na porta. */}
        <div className="quadro-saida">
          {cols.filter((c) => c.id === "pronto" || c.id === "foi").map(coluna)}
          {van && (
            <section className={`quadro-van${tab === "porta" ? " is-active" : ""}`} aria-labelledby="q-van">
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
        {dock && (
          <aside className="quadro-ficha-lado" aria-label="Ficha fixa">
            <div className="quadro-ficha-fixa" data-testid="ficha-fixa">
              <Ficha
                key={dock.pet.appointmentId + dock.col}
                pet={dock.pet}
                col={dock.col}
                readOnly={readOnly}
                onDirtyChange={setFolhaSujo}
                onEntry={closeAnd(onEntry)}
                onExit={closeAnd(onExit)}
                onChanged={onChanged}
              />
              {!readOnly && <div className="quadro-ficha-acoes">{rodapeDaEtapa(dock.pet, dock.col, acoesFicha(dock.pet))}</div>}
            </div>
          </aside>
        )}
      </div>
      {/* A ficha abre em folha por cima do quadro; sem seleção não há nada na tela. */}
      <Folha
        open={!!current && !desktop}
        titulo="Ficha do pet"
        onClose={() => setSel(null)}
        servico={current ? serviceOf(current.pet) : undefined}
        subtitulo={current ? subtituloDaEtapa(current.pet, current.col) : undefined}
        nome={current?.pet.petName}
        dirty={folhaSujo}
        footer={
          current && !readOnly && !desktop ? rodapeDaEtapa(current.pet, current.col, acoesFicha(current.pet)) : undefined
        }
      >
        {current && !desktop && (
          <Ficha
            key={current.pet.appointmentId + current.col}
            pet={current.pet}
            col={current.col}
            readOnly={readOnly}
            onDirtyChange={setFolhaSujo}
            onEntry={closeAnd(onEntry)}
            onExit={closeAnd(onExit)}
            onChanged={onChanged}
          />
        )}
      </Folha>
      <div className="quadro-baixo">
        {data.nextDays.length > 0 && (
          <section aria-labelledby="q-prox">
            <h2 id="q-prox">Próximos dias</h2>
            <p className="quadro-prox-sub">Pets por serviço. Toque no dia para abrir.</p>
            <ul className="quadro-dias">
              {data.nextDays.map((d) => {
                const [sem, num] = splitDayLabel(d.day);
                const services = d.services ?? (["creche", "hotel", "banho"] as const);
                // Total do dia (computador): reservas de creche, hotel e banho; dia sem nada fica esmaecido.
                const total =
                  (services.includes("creche") && !d.closed ? d.daycare.used : 0) +
                  (services.includes("hotel") ? d.boarding.used : 0) +
                  (services.includes("banho") ? d.baths : 0);
                const chips = services.map((s) => {
                  const vazio = s === "creche" ? d.closed : s === "hotel" ? d.boarding.limit === 0 : d.baths === 0;
                  const valor = s === "creche" ? d.daycare.used : s === "hotel" ? d.boarding.used : d.baths;
                  return (
                    <span key={s} className={`quadro-dia-chip svc-${s}${vazio ? " vazio" : ""}`}>
                      <ServiceIcon service={s} size={16} />
                      <b className="quadro-dia-numero">{vazio && (s === "creche" || s === "hotel") ? "Fechada" : String(valor)}</b>
                      <small className="quadro-dia-numero">{s === "creche" ? "Creche" : s === "hotel" ? "Hotel" : "Banho"}</small>
                      {/* Computador: a linha escrita por extenso, com o ícone do serviço (A3 02). */}
                      <span className="quadro-dia-rotulo">{rotuloDia(s, vazio, valor)}</span>
                    </span>
                  );
                });
                return (
                  <li key={d.day} className="quadro-dia-item">
                    <Link
                      className={`quadro-dia-card${total === 0 ? " dia-vazio" : ""}`}
                      href={`/app/agenda/?dia=${d.day}`}
                      aria-label={`Abrir a agenda de ${dayLabel(d.day)}`}
                    >
                      <span className="quadro-dia-data">
                        <small>{sem}</small>
                        <strong>{num}</strong>
                      </span>
                      <span className="quadro-dia-total">
                        <b>{total}</b>
                        <small>{total === 0 ? (d.closed ? "Fechado" : "Sem reservas") : total === 1 ? "reserva" : "reservas"}</small>
                      </span>
                      <span className="quadro-dia-servicos" style={{ gridTemplateColumns: `repeat(${services.length}, minmax(0, 1fr))` }}>
                        {chips}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <section aria-labelledby="q-vac" className="quadro-vac-sec">
          <h2 id="q-vac">Vacinas para renovar</h2>
          {data.vaccinesToRenew.total === 0 ? (
            <span className="vacina-vazia">Nenhuma vacina para renovar</span>
          ) : data.vaccinesToRenew.items?.length ? (
            <>
              {(() => {
                const items = data.vaccinesToRenew.items!;
                const vencidas = items.filter((i) => i.state === "vencida");
                const proximas = items.filter((i) => i.state !== "vencida");
                // O corte é por grupo: até 5 vencidas e até 5 próximas, para um grupo não esconder o outro.
                const visVencidas = vacAll ? vencidas : vencidas.slice(0, 5);
                const visProximas = vacAll ? proximas : proximas.slice(0, 5);
                const escondidos = vencidas.length - visVencidas.length + (proximas.length - visProximas.length);
                const card = (i: (typeof items)[number]) => (
                  <li key={i.petId}>
                    <Link className="vacina-card" href={`/app/clientes/ficha/?id=${i.petId}`}>
                      <PetPortrait name={i.name} id={i.petId} breed={i.breed} {...(i.species ? { species: i.species } : {})} size={56} />
                      <span className="vacina-txt">
                        <strong>{i.name}</strong>
                        <small>{i.tutorName}</small>
                        <span className={`vacina-etiqueta ${i.state === "vencida" ? "erro" : "atencao"}`}>
                          <Icon name={i.state === "vencida" ? "close" : "alert"} size={14} />
                          {prazoVacina(i)}
                        </span>
                      </span>
                      <Icon name="right" size={20} />
                    </Link>
                  </li>
                );
                return (
                  <>
                    {/* Computador: cartão de aviso com etiqueta e pets; os cartões abaixo são do celular (A4 03). */}
                    <VacinasAviso
                      className="quadro-vac-resumo"
                      total={data.vaccinesToRenew.total}
                      alerta={vencidas.length > 0}
                      pets={items.slice(0, 3).map((i) => ({ petId: i.petId, name: i.name, species: i.species, breed: i.breed }))}
                    />
                    <p className="quadro-vac-sub quadro-vac-cartao">
                      {vencidas.length} {vencidas.length === 1 ? "vencida" : "vencidas"} e {proximas.length} {proximas.length === 1 ? "perto de vencer" : "perto de vencer"}
                    </p>
                    {/* Um só link: botão no celular, link simples no computador (CSS). */}
                    <Link className="btn quadro-vac-avisar" href="/app/vacinas/">
                      Avisar os {data.vaccinesToRenew.total} tutores
                    </Link>
                    <div className="quadro-vac-cartao">
                      {visVencidas.length > 0 && (
                        <>
                          <h3>Vencidas</h3>
                          <ul className="quadro-renovar">{visVencidas.map(card)}</ul>
                        </>
                      )}
                      {visProximas.length > 0 && (
                        <>
                          <h3>Vencem em até 30 dias</h3>
                          <ul className="quadro-renovar">{visProximas.map(card)}</ul>
                        </>
                      )}
                      {escondidos > 0 && !vacAll && (
                        <button type="button" className="btn ghost quadro-vac-mais" onClick={() => setVacAll(true)}>
                          Ver os outros {escondidos}
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </>
          ) : (
            <>
              <VacinasAviso
                total={data.vaccinesToRenew.total}
                alerta
                pets={data.vaccinesToRenew.names.map((name) => ({ name }))}
              />
              <a className="btn quadro-vac-avisar" href="/app/vacinas/">
                Avisar os {data.vaccinesToRenew.total} tutores
              </a>
            </>
          )}
        </section>
      </div>
    </>
  );
}

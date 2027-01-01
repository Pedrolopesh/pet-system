"use client";

import type { PetFicha, PetFilter, PetList, PetListItem } from "@petsystem/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/Icon";
import { PetPortrait } from "@/components/design";
import { Skeletons } from "@/components/ui";
import { clientsApi, clinicApi, crecheApi } from "@/lib/api";
import { brDate } from "@/lib/clinic";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const FILTERS: [PetFilter, string][] = [
  ["todos", "Todos"],
  ["vacina_vencida", "Vencidas"],
  ["vacina_30", "Vencem em 30 d."],
  ["saldo_acabando", "Saldo acabando"],
  ["sem_pacote", "Sem pacote"],
];
const EMPTY_BY_FILTER: Partial<Record<PetFilter, string>> = {
  vacina_vencida: "Nenhuma vacina vencida",
  vacina_30: "Nenhuma vacina vence nos próximos 30 dias",
  saldo_acabando: "Nenhum pacote está acabando",
  sem_pacote: "Todos os pets têm pacote",
};
const emptyTitle = (filter: PetFilter, term: string) =>
  term ? "Nenhum pet encontrado" : filter === "todos" ? "Nenhum pet cadastrado ainda" : (EMPTY_BY_FILTER[filter] ?? "Nenhum pet encontrado");
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const vaccineTone = (s: Pick<PetListItem["vaccine"], "state">) =>
  s.state === "vencida" ? "danger" : s.state === "vence_em_breve" ? "warn" : s.state === "sem_registro" ? "" : "ok";

export function PetsTutores({
  initialFilter = "todos",
  title = "Pets e tutores",
  extra,
  fichaAoLado = false,
}: {
  initialFilter?: PetFilter;
  title?: string;
  /** Só Pets e tutores (/app/clientes) abre a ficha ao lado da lista; Vacinas segue em lista. */
  fichaAoLado?: boolean;
  /** Bloco da tela que entra entre o cabeçalho e os filtros. */
  extra?: ReactNode;
}) {
  const toast = useToast();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<PetFilter>(initialFilter);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PetList | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [aberto, setAberto] = useState("");
  const larga = useComputador();
  const computador = larga && fichaAoLado;

  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(
    () =>
      crecheApi.pets(term, filter, page).then(
        (d) => (setData(d), setError("")),
        (e) => setError(friendly(e)),
      ),
    [term, filter, page],
  );
  useEffect(() => {
    void load();
  }, [load]);

  // No computador a ficha abre ao lado da lista; sem escolha, a primeira da lista.
  const fichaId = data?.items.some((i) => i.petId === aberto) ? aberto : (data?.items[0]?.petId ?? "");
  const fichaItem = data?.items.find((i) => i.petId === fichaId) ?? null;

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const from = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  return (
    <div className="cr">
      <PageHeader
        title={title}
        subtitle={
          data
            ? fichaAoLado
              ? `${data.allPets} pets de ${data.tutors} tutores. Toque num pet para ver a ficha.`
              : `${data.allPets} pets de ${data.tutors} tutores · saldos de agora, ${new Date(data.now).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
            : undefined
        }
      >
        <button type="button" className="btn" onClick={() => setCreating(true)}>
          Novo pet
        </button>
      </PageHeader>

      <div className="search cr-find">
        <Icon name="search" size={18} />
        <input
          className="input"
          type="search"
          placeholder="Buscar por pet, tutor ou telefone"
          aria-label="Buscar por pet, tutor ou telefone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      <div className="cr-chips" role="group" aria-label="Filtros">
        {FILTERS.map(([f, label]) => (
          <button
            key={f}
            type="button"
            className={`cr-chip${filter === f ? " on" : ""}`}
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              setPage(1);
            }}
          >
            {label} <b>{data?.counts[f] ?? "–"}</b>
          </button>
        ))}
      </div>

      {data && computador && (
        <div className="pets-titulos">
          <h3>
            {filter === "todos" ? (
              <>
                Todos os pets{" "}
                <small>
                  {data.counts.vacina_vencida} com vacina vencida, {data.counts.vacina_30} vencem em 30 dias.
                </small>
              </>
            ) : (
              <>
                {FILTERS.find(([f]) => f === filter)?.[1]} · {data.total} {data.total === 1 ? "pet" : "pets"}{" "}
                <button
                  type="button"
                  className="btn ghost pets-limpar"
                  onClick={() => {
                    setFilter("todos");
                    setPage(1);
                  }}
                >
                  Limpar filtro
                </button>
              </>
            )}
          </h3>
          <h3>Ficha aberta</h3>
        </div>
      )}
      <div className="pets-split">
      {!data && !error ? (
        <Skeletons count={4} height={56} />
      ) : data && data.items.length === 0 ? (
        <div className="cr-empty-box">
          <strong>{emptyTitle(filter, term)}</strong>
          <p>{term || filter === "todos" ? (term ? "Mude a busca ou o filtro." : "Use Cadastrar pet para começar.") : "Escolha Todos para ver a lista completa."}</p>
        </div>
      ) : (
        data && (
          <div className="cr-table" role="table" aria-label="Pets e tutores">
            <div className="cr-row pt head" role="row">
              <span>Pet</span>
              <span>Tutor</span>
              <span>Pacote · saldo agora</span>
              <span>Vacinas</span>
              <span>Última visita</span>
              <span />
            </div>
            {data.items.map((p) => (
              <div
                key={p.petId}
                className={`cr-row pt pet-card${p.petId === fichaId ? " aberto" : ""}`}
                role="row"
                onClick={() => (computador ? setAberto(p.petId) : router.push(`/app/clientes/ficha/?id=${p.petId}`))}
              >
                <span className="cr-who">
                  <span className="pet-card-retrato">
                    <PetPortrait name={p.name} id={p.petId} species={p.species} breed={p.breed} size={52} />
                  </span>
                  <span>
                    <strong>{p.name}</strong>
                    <small>{[p.breed || "Sem raça", p.ageText].filter(Boolean).join(", ")}</small>
                  </span>
                </span>
                <span className="cr-who">
                  <span>
                    <strong>{p.tutorName}</strong>
                    <small>{p.tutorPhone}</small>
                  </span>
                </span>
                <span>
                  <i className={`cr-pill ${p.packageLabel ? "info" : ""}`}>{p.packageLabel ?? "Sem pacote"}</i>
                </span>
                <span>
                  {/* o nome longo da vacina fica na ficha do pet; aqui o selo é curto */}
                  <i className={`cr-pill ${vaccineTone(p.vaccine)}`}>
                    {p.vaccine.state === "vencida" || p.vaccine.state === "vence_em_breve" ? <Icon name="alert" size={13} /> : null}
                    {p.vaccine.label.replace(/\s*\([^)]*\)/g, "")}
                  </i>
                </span>
                <span>{p.lastVisit ? (p.lastVisit === data.today ? "Hoje" : dm(p.lastVisit)) : "—"}</span>
                <span>
                  <Link className="btn ghost cr-open" href={`/app/clientes/ficha/?id=${p.petId}`} onClick={(e) => e.stopPropagation()}>
                    <span className="cr-open-txt">Abrir</span>
                  </Link>
                </span>
              </div>
            ))}
          </div>
        )
      )}
      {fichaItem && computador && (
        <FichaAberta
          key={fichaItem.petId}
          item={fichaItem}
          outros={(data?.items ?? []).filter(
            (i) => i.petId !== fichaItem.petId && i.tutorName === fichaItem.tutorName && i.tutorPhone === fichaItem.tutorPhone,
          )}
        />
      )}
      </div>

      {data && data.total > 0 && (
        <footer className="cr-pager">
          <span>
            Mostrando {from} a {to} de {data.total}
          </span>
          <span>
            <button type="button" className="btn ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </button>{" "}
            <button type="button" className="btn ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Próxima
            </button>
          </span>
        </footer>
      )}

      {/* as regras dos avisos vêm depois da lista: no celular a lista é a primeira coisa na tela */}
      {extra}

      <NewPetDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(msg) => {
          setCreating(false);
          toast(msg, "ok");
          void load();
        }}
      />
    </div>
  );
}

/* ---------- Ficha aberta (computador, ao lado da lista) ---------- */

const COMPUTADOR = "(min-width: 961px)";
/** A ficha ao lado da lista só existe no computador; no celular o cartão abre a ficha em folha. */
function useComputador() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.(COMPUTADOR);
    if (!mq) return;
    const ler = () => setOn(mq.matches);
    ler();
    mq.addEventListener("change", ler);
    return () => mq.removeEventListener("change", ler);
  }, []);
  return on;
}

function FichaAberta({ item, outros }: { item: PetListItem; outros: PetListItem[] }) {
  const [f, setF] = useState<PetFicha | null>(null);
  useEffect(() => {
    let vivo = true;
    crecheApi.ficha(item.petId).then(
      (d) => vivo && setF(d),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [item.petId]);
  const pacote = f?.pack
    ? `${f.pack.name}${f.pack.total != null ? `, ${f.pack.total - f.pack.left} de ${f.pack.total} usadas` : ""}`
    : (item.packageLabel ?? "Sem pacote");
  const vacina = f?.vaccine ?? item.vaccine;
  const digits = item.tutorPhone.replace(/\D/g, "");
  return (
    <aside className="pet-aberta" aria-label="Ficha aberta" data-testid="ficha-aberta">
      <div className="pet-aberta-topo">
        <div>
          <h4>{item.name}</h4>
          <p>{f?.summary || [item.breed || "Sem raça", item.ageText].filter(Boolean).join(", ")}</p>
        </div>
        <PetPortrait name={item.name} id={item.petId} species={item.species} breed={item.breed} size={84} />
      </div>
      {(vacina.state === "vencida" || vacina.state === "vence_em_breve") && (
        <p className={`cr-pill ${vaccineTone(vacina)} pet-aberta-etiqueta`}>
          <Icon name="alert" size={14} /> {vacina.label.replace(/\s*\([^)]*\)/g, "")}
        </p>
      )}
      <div className="pet-aberta-tutor">
        <span>Tutor</span>
        <strong>{item.tutorName}</strong>
        {digits.length >= 10 ? <a href={`tel:+55${digits}`}>{item.tutorPhone}</a> : <span>{item.tutorPhone}</span>}
        {outros.length > 0 && (
          <span className="pet-aberta-outros">
            Outros pets:{" "}
            {outros.map((o) => (
              <i key={o.petId} className="cr-pill">
                {o.name}
              </i>
            ))}
          </span>
        )}
      </div>
      <ul className="pet-aberta-lista">
        <li>
          <span>Vacinas</span>
          {f?.vaccines.length ? (
            // PET-213: uma vacina por linha, com nome, data e etiqueta de estado.
            <div className="pet-aberta-vacinas">
              {f.vaccines.map((v) => (
                <div key={v.id} className="pet-aberta-vacina">
                  <strong>{v.vaccine}</strong>
                  <small>{v.nextDoseAt ? `até ${brDate(v.nextDoseAt)}` : "sem data"}</small>
                  <i className={`cr-pill ${vaccineTone(v)}`}>
                    {v.state === "vencida" || v.state === "vence_em_breve" ? <Icon name="alert" size={13} /> : null}
                    {v.label.replace(/\s*\([^)]*\)/g, "")}
                  </i>
                </div>
              ))}
            </div>
          ) : (
            <span>{vacina.state === "em_dia" ? "Em dia" : vacina.label.replace(/\s*\([^)]*\)/g, "")}</span>
          )}
        </li>
        <li>
          <span>Pacote</span>
          <span>
            <i className={`cr-pill ${f?.pack || item.packageLabel ? "info" : ""}`}>{pacote}</i>
          </span>
        </li>
        {item.lastVisit && (
          <li>
            <span>Última visita</span>
            <span>{brDate(item.lastVisit)}</span>
          </li>
        )}
      </ul>
      {f?.pickup && (
        <p className="pet-aberta-endereco">
          <span>Endereço de busca</span>
          {f.pickup.missing ? (
            <i className="cr-pill warn">
              <Icon name="alert" size={13} /> Sem endereço de busca
            </i>
          ) : (
            <strong>
              {f.pickup.effective}
              {f.pickup.own ? " · só deste pet" : " · do tutor"}
            </strong>
          )}
        </p>
      )}
      {f?.allergies && (
        <p className="pet-aberta-aviso">
          <Icon name="alert" size={16} /> Alergia: {f.allergies}
        </p>
      )}
      {digits.length >= 10 && (
        <a className="btn" href={`https://wa.me/55${digits}`} target="_blank" rel="noopener noreferrer">
          Avisar o tutor
        </a>
      )}
      <Link className="btn ghost pet-aberta-editar" href={`/app/clientes/ficha/?id=${item.petId}`}>
        Editar ficha
      </Link>
    </aside>
  );
}

/* ---------- Cadastrar pet ---------- */

const digits = (v: string) => v.replace(/\D/g, "");
const thisMonth = () => new Date().toISOString().slice(0, 7);
const birthInFuture = (month: string) => !!month && month > thisMonth();
const BIRTH_FUTURE = "O nascimento ainda não chegou. Escolha este mês ou um anterior, ou deixe em branco.";

function NewPetDrawer({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [breed, setBreed] = useState("");
  const [species, setSpecies] = useState<"cao" | "gato" | "outro">("cao");
  const [birth, setBirth] = useState("");
  const [sex, setSex] = useState<"" | "macho" | "femea">("");
  const [tutor, setTutor] = useState("");
  const [phone, setPhone] = useState("");
  const [tutorPickup, setTutorPickup] = useState("");
  const [petPickup, setPetPickup] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const phoneOk = digits(phone).length === 10 || digits(phone).length === 11;
  const missing = [
    !name.trim() && "o nome do pet",
    !tutor.trim() && "o nome do tutor",
    !phoneOk && "o telefone do tutor (DDD e número)",
  ].filter(Boolean) as string[];

  const reset = () => {
    setName("");
    setBreed("");
    setSpecies("cao");
    setBirth("");
    setSex("");
    setTutor("");
    setPhone("");
    setTutorPickup("");
    setPetPickup("");
    setTried(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  async function submit() {
    setTried(true);
    if (missing.length || busy) return;
    // Antes de criar o tutor e o pet: senão a recusa do nascimento deixa um cadastro pela metade.
    if (birthInFuture(birth)) {
      toast(BIRTH_FUTURE, "error");
      return;
    }
    setBusy(true);
    try {
      const client = await clientsApi.create({
        name: tutor.trim(),
        phone: digits(phone),
        pickupAddress: tutorPickup.trim(),
        pets: [{ name: name.trim(), species, breed: breed.trim(), pickupAddress: petPickup.trim() }],
      });
      const pet = client.pets[0];
      if (pet && (birth || sex)) {
        await clinicApi.updateHealth(pet.id, { birthDate: birth ? `${birth}-01` : null, sex: sex || null });
      }
      const msg = `${name.trim()} cadastrado.`;
      reset();
      onDone(msg);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Cadastrar pet"
      sheet
      onClose={close}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={close}>
            Cancelar
          </button>
          <ActionButton busy={busy} onClick={submit}>
            Salvar pet
          </ActionButton>
        </>
      }
    >
      {tried && missing.length > 0 && (
        <div className="cr-alert danger" role="alert">
          <div>
            <strong>
              {missing.length === 1 ? "Falta 1 item" : `Faltam ${missing.length} itens`} para salvar
            </strong>
            <p>Preencha {missing.join(", ")}.</p>
          </div>
        </div>
      )}
      <h3>Pet</h3>
      <div className="cr-two">
        <label className={`field${tried && !name.trim() ? " bad" : ""}`}>
          <span>Nome do pet *</span>
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          {tried && !name.trim() && <small className="err">Preencha o nome do pet</small>}
        </label>
        <label className="field">
          <span>Raça</span>
          <input
            className="input"
            value={breed}
            maxLength={40}
            onChange={(e) => setBreed(e.target.value)}
            placeholder="Ex.: Beagle"
          />
        </label>
      </div>
      <div className="cr-two">
        <label className="field">
          <span>Espécie</span>
          <select className="select" value={species} onChange={(e) => setSpecies(e.target.value as typeof species)}>
            <option value="cao">Cão</option>
            <option value="gato">Gato</option>
            <option value="outro">Outro</option>
          </select>
        </label>
        <label className="field">
          <span>Sexo</span>
          <select className="select" value={sex} onChange={(e) => setSex(e.target.value as typeof sex)}>
            <option value="">Não informado</option>
            <option value="macho">Macho</option>
            <option value="femea">Fêmea</option>
          </select>
        </label>
      </div>
      <label className="field">
        <span>Nascimento (mês e ano)</span>
        <input className="input" type="month" max={thisMonth()} aria-invalid={birthInFuture(birth)} value={birth} onChange={(e) => setBirth(e.target.value)} />
        {birthInFuture(birth) && <small className="err" role="alert">{BIRTH_FUTURE}</small>}
      </label>
      <h3>Tutor</h3>
      <div className="cr-two">
        <label className={`field${tried && !tutor.trim() ? " bad" : ""}`}>
          <span>Nome do tutor *</span>
          <input className="input" value={tutor} maxLength={80} onChange={(e) => setTutor(e.target.value)} />
        </label>
        <label className={`field${tried && !phoneOk ? " bad" : ""}`}>
          <span>Telefone *</span>
          <input
            className="input"
            inputMode="tel"
            value={phone}
            maxLength={16}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(11) 98765-4321"
          />
          {tried && !phoneOk && <small className="err">Telefone incompleto: DDD e 9 dígitos</small>}
        </label>
      </div>
      <label className="field">
        <span>Endereço de busca do tutor</span>
        <input
          className="input"
          value={tutorPickup}
          maxLength={200}
          onChange={(e) => setTutorPickup(e.target.value)}
          placeholder="Ex.: Rua das Flores, 123"
        />
      </label>
      <label className="field">
        <span>Endereço de busca só deste pet (opcional)</span>
        <input
          className="input"
          value={petPickup}
          maxLength={200}
          onChange={(e) => setPetPickup(e.target.value)}
          placeholder="Vazio usa o endereço do tutor"
        />
      </label>
      <p className="cr-sub">
        Depois de salvar, abra a ficha do pet para incluir quem pode levar e buscar e a carteira de vacina.
      </p>
    </Drawer>
  );
}

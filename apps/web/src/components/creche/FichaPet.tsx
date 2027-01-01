"use client";

import type { PetEditInput, PetFicha, PetSize } from "@petsystem/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PetPortrait } from "@/components/design";
import { Skeletons } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { clinicApi, crecheApi } from "@/lib/api";
import { ApiError } from "@/lib/http";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

const br = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dayLabel = (day: string) => `${dm(day)}, ${WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]}`;
const tone = (s: string) =>
  s === "vencida" ? "danger" : s === "vence_em_breve" ? "warn" : s === "sem_registro" ? "" : "ok";

export function FichaPet() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState<PetFicha | null>(null);
  const [error, setError] = useState("");
  const [vaccineOpen, setVaccineOpen] = useState(false);
  const [vaccinePreset, setVaccinePreset] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [personOpen, setPersonOpen] = useState(false);
  const [pickupOpen, setPickupOpen] = useState(false);

  const load = useCallback(
    () =>
      id
        ? crecheApi.ficha(id).then(
            (d) => (setF(d), setError("")),
            (e) => {
              // PET-213: pet que não existe leva para a lista, sem tela de erro.
              if (e instanceof ApiError && (e.status === 404 || e.status === 400)) router.replace("/app/clientes/");
              else setError(friendly(e));
            },
          )
        : Promise.resolve(),
    [id, router],
  );
  // PET-213: sem pet escolhido, a ficha não tem o que mostrar: vai para a lista.
  useEffect(() => {
    if (!id) router.replace("/app/clientes/");
  }, [id, router]);
  useEffect(() => {
    void load();
  }, [load]);

  async function removePerson(personId: string) {
    try {
      setF(await crecheApi.removeAuthorized(id, personId));
      toast("Pessoa tirada da lista.", "ok");
    } catch (e) {
      toast(friendly(e), "error");
    }
  }

  if (!id) return <Skeletons count={3} height={140} />;
  if (error)
    return (
      <p className="cr-error" role="alert">
        {error}
      </p>
    );
  if (!f) return <Skeletons count={3} height={140} />;

  const first = f.tutor.name.split(" ")[0];
  return (
    <div className="cr">
      <nav className="cr-crumb" aria-label="Você está em">
        <Link href="/app/clientes/">Pets e tutores</Link> › <span>{f.name}</span>
      </nav>
      <header className="cr-ficha-head">
        <PetPortrait name={f.name} id={f.petId} species={f.species} breed={f.breed} size={64} />
        <div>
          <h2>
            {f.name} <i className={`cr-pill ${tone(f.vaccine.state)}`}>{f.vaccine.label}</i>
          </h2>
          <p>{f.summary}</p>
          {f.allergies && <p className="cr-allergy">Alergias: {f.allergies}</p>}
        </div>
        <div className="cr-ficha-actions">
          <button type="button" className="btn ghost" onClick={() => setEditOpen(true)}>
            Editar ficha
          </button>
          <Link className="btn" href={`/app/hoje/?entrada=${f.petId}`}>
            Registrar entrada
          </Link>
        </div>
      </header>

      {f.vaccine.state === "vencida" && (
        <div className="cr-alert danger" role="alert">
          <div>
            <strong>
              {f.vaccine.vaccine} vencida desde {f.vaccine.dueDay ? dm(f.vaccine.dueDay) : ""}
            </strong>
            <p>
              Na entrada, a recepção confere a carteira nova ou registra o motivo para receber. Peça a foto da carteira
              a(o) {first}.
            </p>
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setVaccinePreset(f.vaccine.vaccine ?? "");
              setVaccineOpen(true);
            }}
          >
            Atualizar vacina
          </button>
        </div>
      )}

      <div className="cr-ficha-grid">
        <div className="cr-stack">
          <section className="cr-card">
            <h3>Tutor</h3>
            <div>
              <strong>{f.tutor.name}</strong>
              {f.tutor.phone && <p className="cr-sub">{f.tutor.phone}</p>}
              {f.tutor.email && <p className="cr-sub">{f.tutor.email}</p>}
            </div>
            <div className="cr-split">
              <h4>Autorizados a levar e buscar</h4>
              <button type="button" className="cr-link" onClick={() => setPersonOpen(true)}>
                + Adicionar pessoa
              </button>
            </div>
            {f.authorized.length === 0 ? (
              <p className="cr-sub">Só {first} pode levar e buscar. Adicione quem mais pode.</p>
            ) : (
              <ul className="cr-plain">
                {f.authorized.map((a) => (
                  <li key={a.id}>
                    <span>
                      {a.name}
                      {a.phone ? ` · ${a.phone}` : ""}
                    </span>
                    <button
                      type="button"
                      className="cr-link"
                      onClick={() => void removePerson(a.id)}
                      aria-label={`Tirar ${a.name}`}
                    >
                      Tirar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="cr-card" aria-label="Endereço de busca">
            <h3>Endereço de busca</h3>
            {f.pickup.missing ? (
              <p className="cr-alert warn" role="alert">
                <Icon name="alert" size={16} /> Sem endereço de busca: cadastre o endereço do tutor ou um endereço só para {f.name}.
              </p>
            ) : (
              <p className="cr-sub">
                <strong>{f.pickup.effective}</strong>
                {f.pickup.own ? " · endereço só deste pet" : " · endereço do tutor"}
              </p>
            )}
            <button type="button" className="btn ghost" onClick={() => setPickupOpen(true)}>
              {f.pickup.missing ? "Adicionar endereço" : "Trocar endereço"}
            </button>
          </section>

          <section className="cr-card">
            <header>
              <h3>Pacote</h3>
              {f.pack && <i className="cr-pill ok">{f.pack.mensal ? "Mensal" : `${f.pack.total} diárias`}</i>}
            </header>
            {f.pack ? (
              <>
                {!f.pack.mensal && (
                  <>
                    <p className="cr-big">
                      <b>{f.pack.left}</b> de {f.pack.total} diárias restantes
                    </p>
                    <span className="cr-bar">
                      <i style={{ width: `${f.pack.total ? (f.pack.left / f.pack.total) * 100 : 0}%` }} />
                    </span>
                  </>
                )}
                <p className="cr-sub">
                  {f.pack.name}
                  {f.pack.expiresAt ? ` · válido até ${dm(f.pack.expiresAt)}` : ""}
                </p>
              </>
            ) : (
              <p className="cr-sub">Sem pacote. As visitas contam como diária avulsa.</p>
            )}
            <Link className="btn ghost" href={`/app/pacotes/?pet=${f.petId}`}>
              {f.pack ? "Renovar pacote" : "Vender pacote"}
            </Link>
          </section>
        </div>

        <div className="cr-stack">
          <section className="cr-card">
            <header>
              <h3>Carteira de vacina</h3>
              <button
                type="button"
                className="cr-link"
                onClick={() => {
                  setVaccinePreset("");
                  setVaccineOpen(true);
                }}
              >
                Adicionar vacina
              </button>
            </header>
            {f.vaccines.length === 0 ? (
              <div className="cr-empty-box">
                <strong>Sem vacinas registradas</strong>
                <p>Adicione as vacinas da carteira do pet.</p>
              </div>
            ) : (
              <div className="cr-table" role="table" aria-label="Carteira de vacina">
                <div className="cr-row fv head" role="row">
                  <span>Vacina</span>
                  <span>Aplicada em</span>
                  <span>Vence em</span>
                  <span>Situação</span>
                </div>
                {f.vaccines.map((v) => (
                  <div key={v.id} className="cr-row fv" role="row">
                    <span>{v.vaccine}</span>
                    <span>{br(v.appliedAt)}</span>
                    <span>{v.nextDoseAt ? br(v.nextDoseAt) : "—"}</span>
                    <span>
                      <i className={`cr-pill ${tone(v.state)}`}>{v.label}</i>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="cr-card">
            <header>
              <h3>
                Visitas <small className="cr-sub">{f.visitsSummary}</small>
              </h3>
            </header>
            {f.visits.length === 0 ? (
              <div className="cr-empty-box">
                <strong>Nenhuma visita ainda</strong>
                <p>As entradas e saídas registradas em Hoje aparecem aqui.</p>
              </div>
            ) : (
              <div className="cr-table" role="table" aria-label="Visitas">
                <div className="cr-row fv3 head" role="row">
                  <span>Dia</span>
                  <span>Entrada</span>
                  <span>Saída</span>
                </div>
                {f.visits.map((v, i) => (
                  <div key={`${v.day}-${i}`} className="cr-row fv3" role="row">
                    <span>{dayLabel(v.day)}</span>
                    <span>
                      {v.arrived ? `${v.arrived}${v.arrivedBy ? ` · ${v.arrivedBy.split(" ")[0]}` : ""}` : "—"}
                    </span>
                    <span>
                      {v.departed ? `${v.departed}${v.departedBy ? ` · ${v.departedBy.split(" ")[0]}` : ""}` : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {vaccineOpen && (
        <VaccineDrawer
          open
          petId={f.petId}
          preset={vaccinePreset}
          onClose={() => setVaccineOpen(false)}
          onDone={() => {
            setVaccineOpen(false);
            toast("Vacina registrada.", "ok");
            void load();
          }}
        />
      )}
      {editOpen && (
        <EditDrawer
          ficha={f}
          onClose={() => setEditOpen(false)}
          onDone={(next) => {
            setEditOpen(false);
            setF(next);
            toast("Ficha atualizada.", "ok");
          }}
        />
      )}
      {pickupOpen && (
        <PickupDrawer
          open
          ficha={f}
          onClose={() => setPickupOpen(false)}
          onDone={(next) => {
            setPickupOpen(false);
            setF(next);
          }}
        />
      )}
      <PersonDrawer
        open={personOpen}
        petId={f.petId}
        onClose={() => setPersonOpen(false)}
        onDone={(next) => {
          setPersonOpen(false);
          setF(next);
          toast("Pessoa autorizada.", "ok");
        }}
      />
    </div>
  );
}

function VaccineDrawer({
  open,
  petId,
  preset,
  onClose,
  onDone,
}: {
  open: boolean;
  petId: string;
  /** Nome da vacina que já vem preenchido (o campo segue editável). */
  preset: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  // A gaveta só existe aberta (ver FichaPet): o nome sugerido entra como valor inicial.
  const [vaccine, setVaccine] = useState(preset);
  const [applied, setApplied] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString("en-CA");
  const future = applied !== "" && applied > today;
  const bad = !vaccine.trim() || !applied || future || (next !== "" && next <= applied);

  async function submit() {
    if (bad || busy) return;
    setBusy(true);
    try {
      await clinicApi.addVaccination(petId, { vaccine: vaccine.trim(), appliedAt: applied, nextDoseAt: next || null });
      setVaccine("");
      setApplied("");
      setNext("");
      onDone();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open={open}
      title="Adicionar vacina"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={bad} onClick={submit}>
            Salvar vacina
          </ActionButton>
        </>
      }
    >
      <label className="field">
        <span>Vacina *</span>
        <input
          className="input"
          value={vaccine}
          maxLength={80}
          onChange={(e) => setVaccine(e.target.value)}
          placeholder="Ex.: Antirrábica"
        />
      </label>
      <div className="cr-two">
        <label className="field">
          <span>Aplicada em *</span>
          <input className="input" type="date" value={applied} max={today} onChange={(e) => setApplied(e.target.value)} />
          {future && <small className="err" role="alert">A data de aplicação não pode ser no futuro. Use a data em que a vacina foi dada, ou a de hoje.</small>}
        </label>
        <label className="field">
          <span>Vence em</span>
          <input className="input" type="date" value={next} onChange={(e) => setNext(e.target.value)} />
          {next !== "" && next <= applied && <small className="err">O reforço precisa ser depois da aplicação</small>}
        </label>
      </div>
    </Drawer>
  );
}

/** Painel lateral Endereço de busca (PET-170, tela 04): endereço do tutor (padrão) ou um só deste pet. */
function PickupDrawer({
  open,
  ficha,
  onClose,
  onDone,
}: {
  open: boolean;
  ficha: PetFicha;
  onClose: () => void;
  onDone: (f: PetFicha) => void;
}) {
  const toast = useToast();
  const [own, setOwn] = useState(!!ficha.pickup.own);
  const [text, setText] = useState(ficha.pickup.own ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = ficha.tutor.name.split(" ")[0];
  async function save(value: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await crecheApi.setPickup(ficha.petId, value.trim());
      toast("Endereço de busca salvo.", "ok");
      onDone(next);
    } catch (e) {
      setError(friendly(e));
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open={open}
      title={`Endereço de busca de ${ficha.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={own && !text.trim()} onClick={() => save(own ? text : "")}>
            Salvar endereço
          </ActionButton>
        </>
      }
    >
      <p className="cr-sub">
        Vale para a busca e a entrega. O padrão é o endereço que o tutor cadastra no app; aqui a creche troca só para este pet.
      </p>
      <label className={`cr-opcao${!own ? " on" : ""}`}>
        <input type="radio" name="pickup-origem" checked={!own} onChange={() => setOwn(false)} />
        <span>
          <strong>Usar o endereço do tutor (padrão)</strong>
          <small className="cr-sub">
            {ficha.pickup.tutor
              ? ficha.pickup.tutor
              : `${first} ainda não cadastrou. Quando cadastrar no app, ${ficha.name} passa a usar esse sozinho.`}
          </small>
        </span>
      </label>
      <label className={`cr-opcao${own ? " on" : ""}`}>
        <input type="radio" name="pickup-origem" checked={own} onChange={() => setOwn(true)} />
        <span>
          <strong>Outro endereço só para {ficha.name}</strong>
        </span>
      </label>
      {own && (
        <label className="field">
          <span>Rua e número</span>
          <input
            className="input"
            maxLength={200}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ex.: Rua das Flores, 123"
          />
        </label>
      )}
      {ficha.pickup.own && !own && (
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void save("")}>
          Usar o do tutor
        </button>
      )}
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
    </Drawer>
  );
}

function PersonDrawer({
  open,
  petId,
  onClose,
  onDone,
}: {
  open: boolean;
  petId: string;
  onClose: () => void;
  onDone: (f: PetFicha) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const phoneDigits = phone.replace(/\D/g, "");
  // Telefone é opcional; preenchido, precisa de DDD e número (10 ou 11 dígitos).
  const phoneBad = phoneDigits !== "" && !/^\d{10,11}$/.test(phoneDigits);
  async function submit() {
    if (!name.trim() || phoneBad || busy) return;
    setBusy(true);
    try {
      const f = await crecheApi.addAuthorized(petId, { name: name.trim(), phone });
      setName("");
      setPhone("");
      onDone(f);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open={open}
      title="Adicionar pessoa autorizada"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} disabled={!name.trim() || phoneBad} onClick={submit}>
            Salvar pessoa
          </ActionButton>
        </>
      }
    >
      <label className="field">
        <span>Nome e parentesco *</span>
        <input
          className="input"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Camila (esposa)"
        />
      </label>
      <label className="field">
        <span>Telefone</span>
        <input
          className="input"
          inputMode="tel"
          value={phone}
          maxLength={16}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="(11) 98765-4321"
          aria-invalid={phoneBad}
        />
        {phoneBad && (
          <small className="err" role="alert">
            Telefone com DDD e número: 10 ou 11 dígitos. Confira os números ou deixe em branco.
          </small>
        )}
      </label>
    </Drawer>
  );
}

const PORTES: { value: PetSize | ""; label: string }[] = [
  { value: "", label: "Automático (pelo peso e a idade)" },
  { value: "filhote", label: "Filhote" },
  { value: "pequeno", label: "Pequeno" },
  { value: "medio", label: "Médio" },
  { value: "grande", label: "Grande" },
];

/** Editar ficha (PET-246): corrige pet e tutor; a API só muda o que vai na requisição. */
function EditDrawer({
  ficha,
  onClose,
  onDone,
}: {
  ficha: PetFicha;
  onClose: () => void;
  onDone: (f: PetFicha) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(ficha.name);
  const [breed, setBreed] = useState(ficha.breed);
  const [species, setSpecies] = useState(ficha.species);
  const [size, setSize] = useState<PetSize | "">(ficha.size ?? "");
  const [tutor, setTutor] = useState(ficha.tutor.name);
  const [phone, setPhone] = useState(ficha.tutor.phone);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const digitsOnly = phone.replace(/\D/g, "");
  // Tutor cadastrado sem telefone continua podendo salvar outros campos: o telefone só é conferido se mudou.
  const phoneChanged = digitsOnly !== ficha.tutor.phone.replace(/\D/g, "");
  const phoneOk = !phoneChanged || /^\d{10,11}$/.test(digitsOnly);
  const missing = [
    !name.trim() && "o nome do pet",
    !tutor.trim() && "o nome do tutor",
    !phoneOk && "o telefone do tutor (DDD e número)",
  ].filter(Boolean) as string[];

  async function submit() {
    setTried(true);
    if (missing.length || busy) return;
    setBusy(true);
    try {
      // Só o que mudou vai na requisição: o que não vai, não muda.
      const body: PetEditInput = {};
      if (name.trim() !== ficha.name) body.name = name.trim();
      if (breed.trim() !== ficha.breed) body.breed = breed.trim();
      if (species !== ficha.species) body.species = species;
      if ((size || null) !== ficha.size) body.size = size || null;
      if (tutor.trim() !== ficha.tutor.name) body.tutorName = tutor.trim();
      if (phoneChanged) body.tutorPhone = digitsOnly;
      const next = await crecheApi.editPet(ficha.petId, body);
      onDone(next);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open
      title="Editar ficha"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <ActionButton busy={busy} onClick={submit}>
            Salvar ficha
          </ActionButton>
        </>
      }
    >
      {tried && missing.length > 0 && (
        <div className="cr-alert danger" role="alert">
          <div>
            <strong>{missing.length === 1 ? "Falta 1 item" : `Faltam ${missing.length} itens`} para salvar</strong>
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
          <input className="input" value={breed} maxLength={40} onChange={(e) => setBreed(e.target.value)} />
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
          <span>Porte</span>
          <select className="select" value={size} onChange={(e) => setSize(e.target.value as typeof size)}>
            {PORTES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h3>Tutor</h3>
      <div className="cr-two">
        <label className={`field${tried && !tutor.trim() ? " bad" : ""}`}>
          <span>Nome do tutor *</span>
          <input className="input" value={tutor} maxLength={80} onChange={(e) => setTutor(e.target.value)} />
          {tried && !tutor.trim() && <small className="err">Preencha o nome do tutor</small>}
        </label>
        <label className={`field${tried && !phoneOk ? " bad" : ""}`}>
          <span>Telefone do tutor *</span>
          <input
            className="input"
            inputMode="tel"
            value={phone}
            maxLength={16}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(11) 98765-4321"
          />
          {tried && !phoneOk && <small className="err">Telefone com DDD e número: 10 ou 11 dígitos</small>}
        </label>
      </div>
    </Drawer>
  );
}

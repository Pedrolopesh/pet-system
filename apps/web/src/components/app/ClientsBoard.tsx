"use client";

import type { Client, ClientDetail, Pet, Sale } from "@petsystem/contracts";
import { LABELS, SPECIES } from "@petsystem/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { PetAvatar, PetPhotoButton } from "@/components/PetPhoto";
import { Avatar, EmptyState, Skeletons } from "@/components/ui";
import { clientsApi, salesApi } from "@/lib/api";
import { brl, phone, shortDate, when } from "@/lib/format";
import { ApiError } from "@/lib/http";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const SPECIES_ICON: Record<Pet["species"], string> = { cao: "🐶", gato: "🐱", outro: "🐾" };
type PetForm = { id?: string; key: string; name: string; species: Pet["species"]; breed: string; pickupAddress: string };
const newPet = (): PetForm => ({ key: Math.random().toString(36).slice(2), name: "", species: "cao", breed: "", pickupAddress: "" });

export function ClientsBoard() {
  const toast = useToast();
  const { me } = useSession();
  const clinic = me?.shop.businessTypes.includes("clinica") ?? false;
  const params = useSearchParams();
  const router = useRouter();
  const [list, setList] = useState<Client[] | null>(null);
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<ClientDetail | null>(null);
  const [history, setHistory] = useState<Sale[]>([]);
  async function sendPhoto(petId: string, file: File) {
    try {
      const pet = await clientsApi.petPhoto(petId, file);
      setDetail((d) => (d ? { ...d, pets: d.pets.map((p) => (p.id === pet.id ? pet : p)) } : d));
      toast("Foto salva.");
    } catch (e) {
      toast(friendly(e), "error");
    }
  }
  // Atalho "cadastrar cliente" (vindo da agenda) já abre o formulário.
  const [formOpen, setFormOpen] = useState(() => params.get("novo") === "1");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "", notes: "", pickupAddress: "", pets: [newPet()] });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Conversas de atendimento do cliente: quando existem, a API exige confirmação com a contagem.
  const [convCount, setConvCount] = useState<number | null>(null);

  const load = useCallback((term: string) => clientsApi.list(term).then(setList, (e) => toast(friendly(e), "error")), [toast]);
  // Busca no servidor (nome, telefone ou nome do pet) com uma pequena espera ao digitar.
  useEffect(() => {
    const t = setTimeout(() => void load(q), 250);
    return () => clearTimeout(t);
  }, [q, load]);

  async function openDetail(c: Client) {
    setDetail({ ...c, stats: { purchases: 0, spent: 0, lastPurchaseAt: null } });
    setHistory([]);
    setConfirmDelete(false);
    setConvCount(null);
    try {
      const [d, s] = await Promise.all([clientsApi.get(c.id), salesApi.list({ clientId: c.id, days: 366, pageSize: 10 })]);
      setDetail(d);
      setHistory(s.items);
    } catch (e) {
      toast(friendly(e), "error");
    }
  }

  const openForm = useCallback((c?: Client) => {
    setEditingId(c?.id ?? null);
    setForm({
      name: c?.name ?? "",
      phone: c ? phone(c.phone) : "",
      email: c?.email ?? "",
      notes: c?.notes ?? "",
      pickupAddress: c?.pickupAddress ?? "",
      pets: c ? c.pets.map((p) => ({ ...p, key: p.id, pickupAddress: p.pickupAddress ?? "" })) : [newPet()],
    });
    setFormError("");
    setDetail(null);
    setFormOpen(true);
  }, []);

  useEffect(() => {
    if (params.get("novo") === "1") router.replace("/app/clientes/");
  }, [params, router]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    const body = { ...form, pets: form.pets.filter((p) => p.name.trim()).map(({ id, name, species, breed, pickupAddress }) => ({ id, name, species, breed, pickupAddress })) };
    try {
      if (editingId) {
        const updated = await clientsApi.update(editingId, body);
        setList((all) => all?.map((c) => (c.id === updated.id ? updated : c)) ?? null);
        toast("Cliente atualizado.");
      } else {
        const created = await clientsApi.create(body);
        setList((all) => [created, ...(all ?? [])]);
        toast("Cliente cadastrado.");
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(friendly(err));
    } finally {
      setSaving(false);
    }
  }

  /** Ao abrir a confirmação, a contagem de conversas de atendimento vem da API (0 = sem conversas). */
  async function checkConversations(c: ClientDetail) {
    try {
      const { conversations } = await clientsApi.supportCount(c.id);
      setConvCount(conversations);
    } catch {
      // Sem contagem a confirmação segue normal; a API continua barrando a exclusão sem confirm.
    }
  }

  async function remove(c: ClientDetail, confirmed = false) {
    try {
      await clientsApi.remove(c.id, confirmed);
      setList((all) => all?.filter((x) => x.id !== c.id) ?? null);
      setDetail(null);
      setConfirmDelete(false);
      setConvCount(null);
      toast("Cliente apagado.");
    } catch (e) {
      // Com conversas no atendimento: a API devolve 409 com a contagem; a tela mostra e pede o ok.
      if (e instanceof ApiError && e.code === "CONFIRM_REQUIRED") {
        setConvCount((e.details?.conversations as number) ?? 0);
        return;
      }
      toast(friendly(e), "error");
    }
  }

  const setPet = (key: string, patch: Partial<PetForm>) =>
    setForm((f) => ({ ...f, pets: f.pets.map((p) => (p.key === key ? { ...p, ...patch } : p)) }));

  // PET-90: uma linha por pet (tutor com vários pets aparece uma vez por pet); tutor sem pet fica na lista.
  const rows = (list ?? []).flatMap((c) =>
    c.pets.length
      ? c.pets.map((p) => ({ key: p.id, client: c, pet: p as Pet | null }))
      : [{ key: c.id, client: c, pet: null as Pet | null }],
  );
  const petCount = (list ?? []).reduce((n, c) => n + c.pets.length, 0);

  return (
    <div className="stack-page">
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input className="input" type="search" placeholder="Buscar por pet, tutor ou telefone" aria-label="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn" onClick={() => openForm()}><Icon name="plus" size={18} /> Novo cliente</button>
      </div>

      {!list ? (
        <div className="card client-table"><Skeletons count={6} height={52} /></div>
      ) : list.length ? (
        <section className="card client-table" aria-label="Pets e tutores">
          <div className="client-thead" aria-hidden="true">
            <span>Pet</span>
            <span>Tutor</span>
            <span />
          </div>
          {rows.map(({ key, client: c, pet }) => (
            <div key={key} className="client-row">
              <div className="cell-pet">
                {pet ? (
                  <>
                    <Avatar name={pet.name} size={40} />
                    <span className="pname">
                      <strong><span aria-hidden="true">{SPECIES_ICON[pet.species]}</span> {pet.name}</strong>
                      <small className="muted">{LABELS.species[pet.species]}{pet.breed ? ` · ${pet.breed}` : ""}</small>
                    </span>
                  </>
                ) : (
                  <span className="muted" aria-hidden="true">—</span>
                )}
              </div>
              <div className="cell-tutor">
                <strong>{c.name}</strong>
                <small className="muted num">{c.phone ? phone(c.phone) : "sem telefone"}</small>
              </div>
              {/* O rótulo nomeia tutor e pet: com dois pets o mesmo tutor não deixa dois botões iguais. */}
              <button type="button" className="btn quiet abrir" aria-label={pet ? `Abrir ${c.name}, pet ${pet.name}` : `Abrir ${c.name}`} onClick={() => openDetail(c)}>Abrir</button>
            </div>
          ))}
        </section>
      ) : q ? (
        <EmptyState icon="search" title="Ninguém encontrado" text={`Nenhum cliente ou pet com “${q}”.`}>
          {/* Abre o formulário direto: o ?novo=1 só vale na primeira abertura da página. */}
          <button className="btn sm" onClick={() => openForm()}>Cadastrar pet novo</button>
        </EmptyState>
      ) : (
        <EmptyState icon="paw" title="Nenhum cliente ainda" text="Cadastre o tutor e os pets para agendar e ver o histórico de cada um.">
          <button className="btn sm" onClick={() => openForm()}>Cadastrar cliente</button>
        </EmptyState>
      )}

      {/* PET-90: a contagem no desenho aprovado é "X pets de Y tutores"; sem paginação a lista traz todos. */}
      {list && list.length > 0 && (
        <p className="muted small">{`Mostrando ${petCount} ${petCount === 1 ? "pet" : "pets"} de ${list.length} ${list.length === 1 ? "tutor" : "tutores"}`}</p>
      )}

      <Modal
        open={detail !== null}
        title={detail?.name ?? ""}
        wide
        onClose={() => setDetail(null)}
        footer={
          detail &&
          (confirmDelete ? (
            <>
              <span className="muted small grow">
                {convCount
                  ? `Ao apagar ${detail.name}, as ${convCount} conversa${convCount === 1 ? "" : "s"} dele no atendimento somem junto com a conta.`
                  : `Apagar ${detail.name} e os pets? As vendas ficam no histórico, sem o nome.`}
              </span>
              <button className="btn quiet" onClick={() => { setConfirmDelete(false); setConvCount(null); }}>Voltar</button>
              <button className="btn danger" onClick={() => remove(detail, (convCount ?? 0) > 0)}>Apagar</button>
            </>
          ) : (
            <>
              <button className="btn quiet" onClick={() => { setConfirmDelete(true); void checkConversations(detail); }}><Icon name="trash" size={16} /> Apagar</button>
              <button className="btn" onClick={() => openForm(detail)}><Icon name="edit" size={16} /> Editar</button>
            </>
          ))
        }
      >
        {detail && (
          <div className="client-detail">
            <div className="kpis">
              <div><small>Compras</small><strong className="num">{detail.stats.purchases}</strong></div>
              <div><small>Total gasto</small><strong className="num">{brl(detail.stats.spent)}</strong></div>
              <div><small>Última compra</small><strong>{detail.stats.lastPurchaseAt ? shortDate(detail.stats.lastPurchaseAt) : "—"}</strong></div>
            </div>
            <p className="info">{detail.phone ? phone(detail.phone) : "Sem telefone"} · {detail.email || "sem e-mail"}</p>
            {detail.pickupAddress ? (
              <p className="info">Endereço de busca: {detail.pickupAddress}</p>
            ) : (
              <p className="info" role="alert">Sem endereço de busca: cadastre o endereço do tutor ou um endereço só para o pet.</p>
            )}
            {detail.notes && <p className="muted">{detail.notes}</p>}
            <h3>Pets</h3>
            <div className="pet-cards">
              {detail.pets.map((p) => (
                <div key={p.id} className="pet-card">
                  <PetAvatar photoUrl={p.photoUrl} species={p.species} name={p.name} />
                  <div><strong>{p.name}</strong><small className="muted">{LABELS.species[p.species]}{p.breed ? ` · ${p.breed}` : ""}</small></div>
                  <PetPhotoButton hasPhoto={!!p.photoUrl} petName={p.name} onError={(m) => toast(m, "error")} onPick={(file) => sendPhoto(p.id, file)} />
                  {clinic && <Link className="btn sm ghost" href={`/app/clinica/pet/?id=${p.id}`}>Ficha clínica</Link>}
                </div>
              ))}
              {!detail.pets.length && <p className="muted">Nenhum pet cadastrado.</p>}
            </div>
            <h3>Últimas compras</h3>
            {history.length ? (
              <ul className="hist">
                {history.map((s) => (
                  <li key={s.id}>
                    <span>#{s.number} · {when(s.at)}</span>
                    <span className="muted items">{s.items.map((i) => i.name).join(", ")}</span>
                    <strong className="num">{brl(s.total)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nenhuma compra registrada.</p>
            )}
          </div>
        )}
      </Modal>

      <Modal open={formOpen} title={editingId ? "Editar cliente" : "Novo cliente"} wide onClose={() => setFormOpen(false)} footer={<button className="btn" form="client-form" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button>}>
        <form id="client-form" className="form-grid" onSubmit={save}>
          <label className="field full"><span>Nome do tutor</span><input className="input" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field"><span>Telefone (com DDD)</span><input className="input" inputMode="tel" placeholder="(48) 99999-0000" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>{/* scan-allow: placeholder de telefone (dado falso) */}
          <label className="field"><span>E-mail</span><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="field full"><span>Endereço de busca do tutor</span><input className="input" maxLength={200} placeholder="Ex.: Rua das Flores, 123" value={form.pickupAddress} onChange={(e) => setForm({ ...form, pickupAddress: e.target.value })} /></label>
          <label className="field full"><span>Observações</span><textarea className="input" rows={2} maxLength={500} placeholder="Ex.: Thor tem alergia a frango" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <fieldset className="full pets-form">
            <legend>Pets</legend>
            {form.pets.map((p, i) => (
              <div key={p.key} className="pet-row">
                <input className="input" placeholder="Nome" maxLength={40} aria-label={`Nome do pet ${i + 1}`} value={p.name} onChange={(e) => setPet(p.key, { name: e.target.value })} />
                <select className="select" aria-label={`Espécie do pet ${i + 1}`} value={p.species} onChange={(e) => setPet(p.key, { species: e.target.value as Pet["species"] })}>
                  {SPECIES.map((s) => <option key={s} value={s}>{LABELS.species[s]}</option>)}
                </select>
                <input className="input" placeholder="Raça" maxLength={40} aria-label={`Raça do pet ${i + 1}`} value={p.breed} onChange={(e) => setPet(p.key, { breed: e.target.value })} />
                <input className="input" placeholder="Endereço de busca (vazio usa o do tutor)" maxLength={200} aria-label={`Endereço de busca do pet ${i + 1}`} value={p.pickupAddress} onChange={(e) => setPet(p.key, { pickupAddress: e.target.value })} />
                <button type="button" className="icon-btn" aria-label={`Remover pet ${i + 1}`} onClick={() => setForm({ ...form, pets: form.pets.filter((x) => x.key !== p.key) })}><Icon name="trash" size={16} /></button>
              </div>
            ))}
            <button type="button" className="btn ghost sm" onClick={() => setForm({ ...form, pets: [...form.pets, newPet()] })}><Icon name="plus" size={16} /> Adicionar pet</button>
          </fieldset>
          {formError && <p className="error full" role="alert">{formError}</p>}
        </form>
      </Modal>
    </div>
  );
}

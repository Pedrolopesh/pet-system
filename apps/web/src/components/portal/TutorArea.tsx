"use client";

import type { PublicShop, TutorAppointment, TutorMe } from "@petsystem/contracts";
import { brl, LABELS } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { EmptyState, Skeletons } from "@/components/ui";
import { brDate } from "@/lib/clinic";
import { lojaLink, useLoja } from "@/lib/loja";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { hasCreche } from "@/lib/theme";
import { lastShop, publicApi, tutorApi, tutorToken } from "@/lib/tutor";
import { PetAvatar, PetPhotoButton } from "@/components/PetPhoto";
import { InstallApp } from "./InstallApp";
import { PortalFrame } from "./PortalFrame";
import { TutorDiary } from "./TutorDiary";
import { TutorLogin } from "./TutorLogin";
import { TutorSupport } from "./TutorSupport";

const WHEN = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const noopSubscribe = () => () => {};

export function TutorArea() {
  const loja = useLoja();
  const param = loja.slug;
  // Sem ?loja (app instalado), usa a última loja aberta neste aparelho; null = ainda lendo.
  const stored = useSyncExternalStore(noopSubscribe, lastShop.get, () => null);
  if (loja.invalido) return <PortalFrame slug=""><EmptyState icon="search" title="Endereço não encontrado" text="Confira o link com a sua creche." /></PortalFrame>;
  if (!param && stored === null) return <PortalFrame slug=""><Skeletons count={3} height={120} /></PortalFrame>;
  return <TutorShop key={param || stored} slug={param || stored || ""} />;
}

function TutorShop({ slug }: { slug: string }) {
  const toast = useToast();
  const loja = useLoja();
  const link = (page: string, query = "") => lojaLink({ ...loja, slug }, page, query);
  const [shop, setShop] = useState<PublicShop | null>(null);
  const [me, setMe] = useState<TutorMe | null>(null);
  const [state, setState] = useState<"loading" | "login" | "ready">(() => (tutorToken.get(slug) ? "loading" : "login"));
  const [failure, setFailure] = useState("");
  const [tab, setTab] = useState<"proximos" | "diario" | "avisos" | "pets" | "historico" | "atendimento">("proximos");
  const [newPet, setNewPet] = useState<{ name: string; species: "cao" | "gato" | "outro"; breed: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setMe(await tutorApi.me(slug));
      setState("ready");
    } catch {
      setState("login");
    }
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    publicApi.shop(slug).then(
      (s) => {
        setShop(s);
        lastShop.set(slug);
      },
      (e) => setFailure(friendly(e)),
    );
    if (!tutorToken.get(slug)) return;
    tutorApi.me(slug).then(
      (data) => {
        setMe(data);
        setState("ready");
      },
      () => setState("login"),
    );
  }, [slug]);

  async function cancel(a: TutorAppointment) {
    try {
      setMe(await tutorApi.cancel(slug, a.id));
      toast("Agendamento cancelado.");
    } catch (e) {
      toast(friendly(e), "error");
    }
  }
  async function sendPhoto(petId: string, file: File) {
    try {
      setMe(await tutorApi.petPhoto(slug, petId, file));
      toast("Foto salva.");
    } catch (err) {
      toast(friendly(err), "error");
    }
  }
  async function addPet(e: FormEvent) {
    e.preventDefault();
    if (!newPet) return;
    try {
      setMe(await tutorApi.addPet(slug, newPet));
      setNewPet(null);
      toast("Pet cadastrado.");
    } catch (err) {
      toast(friendly(err), "error");
    }
  }

  if (!slug) return <PortalFrame slug=""><EmptyState icon="search" title="Loja não informada" text="Use o link que a loja enviou." /></PortalFrame>;
  if (failure) return <PortalFrame slug={slug}><EmptyState icon="calendar" title="Portal indisponível" text={failure} /></PortalFrame>;
  if (!shop || state === "loading") return <PortalFrame slug={slug} shop={shop ?? undefined}><Skeletons count={3} height={120} /></PortalFrame>;
  if (state === "login" || !me)
    return (
      <PortalFrame slug={slug} shop={shop}>
        <div className="tutor-entry">
          <h1>Sua área em {shop.name}</h1>
          <p className="muted">Veja e cancele agendamentos, acompanhe as vacinas e cadastre seus pets.</p>
          <TutorLogin slug={slug} isDemo={shop.isDemo} onDone={() => void load()} />
        </div>
      </PortalFrame>
    );

  const row = (a: TutorAppointment, actions: boolean) => (
    <li key={a.id} className={`tutor-appt st-${a.status}`}>
      <div>
        <strong>{a.service} · {a.pet.name}</strong>
        <small>{WHEN.format(new Date(a.startsAt))}{a.professional ? ` · com ${a.professional}` : ""} · {brl(a.price)}</small>
      </div>
      <span className="badge gray">{LABELS.status[a.status]}</span>
      {actions && (a.cancellable ? (
        <button className="btn sm quiet danger-text" onClick={() => cancel(a)}>Cancelar</button>
      ) : (
        <small className="muted">Para cancelar, fale com a loja</small>
      ))}
    </li>
  );

  return (
    <PortalFrame slug={slug} shop={shop} tutorName={me.client.name}>
      <section className="tutor-home">
        <header className="tutor-hello rise">
          <div>
            <h1>Olá, {me.client.name.split(" ")[0]}!</h1>
            <p className="muted">{me.pets.map((p) => p.name).join(", ")} {me.pets.length === 1 ? "está" : "estão"} em boas mãos.</p>
          </div>
          <div className="row-center">
            {hasCreche(shop.businessTypes) && <Link className="btn" href={link("portal/reservas")}><Icon name="calendar" size={16} /> Pedir reserva</Link>}
            {hasCreche(shop.businessTypes) && <Link className="btn ghost" href={link("portal/reservas", "v=minhas")}>Minhas reservas</Link>}
            <Link className={hasCreche(shop.businessTypes) ? "btn ghost" : "btn"} href={link("agendar")}><Icon name="calendar" size={16} /> Novo agendamento</Link>
            <button className="btn quiet" onClick={() => (tutorToken.clear(slug), setMe(null), setState("login"))}><Icon name="logout" size={16} /> Sair</button>
          </div>
        </header>
        <div className="segmented" role="tablist" aria-label="Seções">
          {([["proximos", `Próximos (${me.upcoming.length})`], ["diario", "Fotos e vídeos"], ["avisos", `Avisos (${me.notices.length})`], ["pets", "Pets e vacinas"], ["historico", "Histórico"], ["atendimento", "Fale com a creche"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>

        {tab === "proximos" && (
          <section className="card panel">
            {me.upcoming.length ? <ul className="tutor-list">{me.upcoming.map((a) => row(a, true))}</ul> : (
              <EmptyState icon="calendar" title="Nada agendado" text="Que tal marcar o próximo banho ou consulta?">
                <Link className="btn sm" href={link("agendar")}>Agendar</Link>
              </EmptyState>
            )}
            <p className="muted small">Cancelamentos pelo portal até {shop.cancelNoticeHours} horas antes do horário.</p>
          </section>
        )}

        {tab === "diario" && <TutorDiary slug={slug} />}

        {tab === "avisos" && (
          <section className="card panel">
            {me.notices.length ? (
              <ul className="tutor-list tutor-notices">
                {me.notices.map((n) => (
                  <li key={n.id}>
                    <p>{n.text}</p>
                    <small className="muted">
                      {n.author} · enviado em {brDate(n.sentAt)}{n.day ? ` · sobre o dia ${brDate(n.day)}` : ""}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon="bell" title="Nenhum aviso por enquanto" text="Quando a creche avisar algo, aparece aqui." />
            )}
          </section>
        )}

        {tab === "pets" && (
          <div className="tutor-pets">
            {me.pets.map((p) => (
              <article key={p.id} className="card panel">
                <header className="pet-head">
                  <PetAvatar photoUrl={p.photoUrl} species={p.species} name={p.name} />
                  <div><h3>{p.name}</h3><span className="muted small">{p.breed || LABELS.species[p.species]}</span></div>
                  <PetPhotoButton hasPhoto={!!p.photoUrl} petName={p.name} onError={(m) => toast(m, "error")} onPick={(file) => sendPhoto(p.id, file)} />
                </header>
                {p.vaccines.length ? (
                  <ul className="tutor-vaccines">
                    {p.vaccines.map((v) => (
                      <li key={v.vaccine}>
                        <span><strong>{v.vaccine}</strong><small className="muted">Aplicada em {brDate(v.appliedAt)}</small></span>
                        {v.nextDoseAt ? (
                          <span className={`badge ${v.overdue ? "danger" : "ok"}`}>{v.overdue ? "Reforço vencido" : "Reforço"} {brDate(v.nextDoseAt)}</span>
                        ) : <span className="badge gray">sem reforço</span>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted small">Nenhuma vacina registrada pela loja.</p>}
              </article>
            ))}
            {newPet ? (
              <form className="card panel form" onSubmit={addPet}>
                <h3>Novo pet</h3>
                <div className="form-grid">
                  <label className="field"><span>Nome</span><input className="input" required maxLength={40} value={newPet.name} onChange={(e) => setNewPet({ ...newPet, name: e.target.value })} /></label>
                  <label className="field"><span>Espécie</span>
                    <select className="select" value={newPet.species} onChange={(e) => setNewPet({ ...newPet, species: e.target.value as "cao" | "gato" | "outro" })}>
                      <option value="cao">Cão</option><option value="gato">Gato</option><option value="outro">Outro</option>
                    </select>
                  </label>
                </div>
                <label className="field"><span>Raça (opcional)</span><input className="input" maxLength={40} value={newPet.breed} onChange={(e) => setNewPet({ ...newPet, breed: e.target.value })} /></label>
                <div className="form-actions"><button type="button" className="btn quiet" onClick={() => setNewPet(null)}>Cancelar</button><button className="btn">Salvar</button></div>
              </form>
            ) : (
              <button className="btn ghost add-pet" onClick={() => setNewPet({ name: "", species: "cao", breed: "" })}><Icon name="plus" size={16} /> Cadastrar outro pet</button>
            )}
          </div>
        )}

        {tab === "historico" && (
          <section className="card panel">
            {me.past.length ? <ul className="tutor-list">{me.past.map((a) => row(a, false))}</ul> : <EmptyState icon="receipt" title="Sem histórico ainda" />}
          </section>
        )}

        {tab === "atendimento" && <TutorSupport slug={slug} shopName={shop.name} />}

        {/* PET-9: convite de instalação do app, visível só para quem já entrou. */}
        <InstallApp />
      </section>
    </PortalFrame>
  );
}

"use client";

import type { PublicShop, TutorAppointment, TutorMe } from "@petsystem/contracts";
import { brl, LABELS } from "@petsystem/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { CardServico } from "@/components/CardServico";
import { PetPortrait } from "@/components/design";
import { Icon } from "@/components/Icon";
import { EmptyState, Skeletons } from "@/components/ui";
import { brDate } from "@/lib/clinic";
import { lojaLink, useLoja } from "@/lib/loja";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { hasCreche, nomeLugar } from "@/lib/theme";
import { lastShop, publicApi, tutorApi, tutorToken } from "@/lib/tutor";
import { PetAvatar, PetPhotoButton } from "@/components/PetPhoto";
import { BanhoEstado } from "./BanhoEstado";
import { CarroDoTutor } from "./CarroDoTutor";
import { InstallApp } from "./InstallApp";
import { PortalFrame } from "./PortalFrame";
import { TutorCalendario } from "./TutorCalendario";
import { TutorDiaAberto } from "./TutorDiaAberto";
import { TutorDiary } from "./TutorDiary";
import { TutorLogin } from "./TutorLogin";
import { TutorAtendimento } from "./TutorAtendimento";

const WHEN = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const DIA = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short" });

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
  // "Agora" compara com a hora da abertura da tela; o portal recarrega os dados ao voltar para ele.
  const [nowMs] = useState(() => Date.now());
  // O menu de baixo da tela de reservas volta para a aba pedida (?tab=avisos ou ?tab=pets); a área só aparece depois do login.
  const [tab, setTab] = useState<"proximos" | "calendario" | "dia" | "diario" | "avisos" | "pets" | "historico" | "atendimento" | "mais" | "endereco">(() => {
    const t = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
    return t === "calendario" || t === "dia" || t === "avisos" || t === "pets" || t === "mais" || t === "endereco" ? t : "proximos";
  });
  const [newPet, setNewPet] = useState<{ name: string; species: "cao" | "gato" | "outro"; breed: string } | null>(null);
  const [pickupDraft, setPickupDraft] = useState<string | null>(null);
  const [pickupBusy, setPickupBusy] = useState(false);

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
    const nome = newPet.name.trim().toLocaleLowerCase("pt-BR");
    if (me?.pets.some((p) => p.name.trim().toLocaleLowerCase("pt-BR") === nome && p.species === newPet.species)) {
      toast(`Você já tem ${newPet.name.trim()} cadastrado. Mude o nome se for outro pet.`, "error");
      return;
    }
    try {
      setMe(await tutorApi.addPet(slug, newPet));
      setNewPet(null);
      toast("Pet cadastrado.");
    } catch (err) {
      toast(friendly(err), "error");
    }
  }

  async function savePickup() {
    if (pickupDraft === null || pickupBusy) return;
    setPickupBusy(true);
    try {
      setMe(await tutorApi.pickupAddress(slug, pickupDraft.trim()));
      setPickupDraft(null);
      toast("Endereço de busca salvo.");
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setPickupBusy(false);
    }
  }

  if (!slug) return <PortalFrame slug=""><EmptyState icon="search" title="Endereço sem creche" text="Use o link que a sua creche enviou." /></PortalFrame>;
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

  // O serviço vem da API (serviceKind): o portal usa o mesmo card da equipe, sem regra própria.
  const when = (a: TutorAppointment) => WHEN.format(new Date(a.startsAt));
  const cardRow = (a: TutorAppointment, actions: boolean) => (
    <li key={a.id} className="tutor-card">
      <CardServico
        servico={a.serviceKind!}
        tamanho="linha"
        nome={a.pet.name}
        situacao={`${a.service}${a.professional ? ` · com ${a.professional}` : ""}`}
        faixa={when(a)}
        nota={`${LABELS.status[a.status]} · ${brl(a.price)}`}
        retrato={<PetPortrait name={a.pet.name} id={a.pet.id} size={40} />}
      />
      {actions && (a.cancellable ? (
        <button className="btn sm quiet danger-text" onClick={() => cancel(a)}>Cancelar</button>
      ) : (
        <small className="muted">Para cancelar, fale com a {nomeLugar(shop?.businessTypes)}</small>
      ))}
    </li>
  );
  // "Agora" é onde o pet está neste momento: só quem já deu entrada (em atendimento ou pronto), um card por pet.
  const agora = me.upcoming.filter((a) => a.serviceKind && (a.status === "em_atendimento" || a.status === "pronto"));
  const ate = (a: TutorAppointment) => {
    const fim = new Date(a.endsAt);
    const hora = fim.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    // Saída em outro dia (hotel): a data entra, senão a estadia parece acabar hoje.
    return fim.toDateString() === new Date(nowMs).toDateString() ? `até ${hora}` : `até ${DIA.format(fim)}, ${hora}`;
  };

  const row = (a: TutorAppointment, actions: boolean) => a.serviceKind ? cardRow(a, actions) : (
    <li key={a.id} className={`tutor-appt st-${a.status}`}>
      <div>
        <strong>{a.service} · {a.pet.name}</strong>
        <small>{WHEN.format(new Date(a.startsAt))}{a.professional ? ` · com ${a.professional}` : ""} · {brl(a.price)}</small>
      </div>
      <span className="badge gray">{LABELS.status[a.status]}</span>
      {actions && (a.cancellable ? (
        <button className="btn sm quiet danger-text" onClick={() => cancel(a)}>Cancelar</button>
      ) : (
        <small className="muted">Para cancelar, fale com a {nomeLugar(shop?.businessTypes)}</small>
      ))}
    </li>
  );

  return (
    <PortalFrame slug={slug} shop={shop} tutorName={me.client.name}>
      <section className="tutor-home">
        <header className="tutor-hello rise">
          <div>
            {hasCreche(shop.businessTypes) ? (
              <>
                <h1>Oi, {me.client.name.split(" ")[0]}</h1>
                <p className="muted">{shop.name}</p>
              </>
            ) : (
              <>
                <h1>Olá, {me.client.name.split(" ")[0]}!</h1>
                <p className="muted">{me.pets.map((p) => p.name).join(", ")} {me.pets.length === 1 ? "está" : "estão"} em boas mãos.</p>
              </>
            )}
          </div>
          <div className="row-center">
            {hasCreche(shop.businessTypes) && <Link className="btn" href={link("portal/reservas")}><Icon name="calendar" size={16} /> Pedir reserva</Link>}
            {hasCreche(shop.businessTypes) && <Link className="btn ghost" href={link("portal/reservas", "v=minhas")}>Minhas reservas</Link>}
            <Link className={hasCreche(shop.businessTypes) ? "btn ghost" : "btn"} href={link("agendar")}><Icon name="calendar" size={16} /> Novo agendamento</Link>
            <button className="btn quiet" onClick={() => (tutorToken.clear(slug), setMe(null), setState("login"))}><Icon name="logout" size={16} /> Sair</button>
          </div>
        </header>
        <div className="segmented" role="tablist" aria-label="Seções">
          {/* PET-143: na creche vêm primeiro reservas, pets e vacinas e o diário; o resto depois. */}
          {(hasCreche(shop.businessTypes)
            ? ([["proximos", `Próximos (${me.upcoming.length})`], ["pets", "Pets e vacinas"], ["diario", "Fotos e vídeos"], ["dia", "Dia do pet"], ["calendario", "Calendário"], ["avisos", `Avisos (${me.notices.length})`], ["historico", "Histórico"], ["atendimento", "Fale com a creche"], ["endereco", "Endereço de busca"]] as const)
            : ([["proximos", `Próximos (${me.upcoming.length})`], ["diario", "Fotos e vídeos"], ["avisos", `Avisos (${me.notices.length})`], ["pets", "Pets e vacinas"], ["historico", "Histórico"], ["atendimento", "Fale com a creche"], ["endereco", "Endereço de busca"]] as const)
          ).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>

        {tab === "proximos" && <CarroDoTutor slug={slug} />}
        {tab === "proximos" && agora.length > 0 && (
          <section className="tutor-agora" aria-labelledby="tutor-agora">
            <h2 id="tutor-agora">Agora</h2>
            {agora.map((a) => (
              <div key={a.id}>
                <CardServico
                  servico={a.serviceKind!}
                  tamanho="celular"
                  nome={a.pet.name}
                  situacao={a.service}
                  faixa={ate(a)}
                  retrato={<PetPortrait name={a.pet.name} id={a.pet.id} size={56} />}
                />
                {a.serviceKind === "banho" && <BanhoEstado slug={slug} appointment={a} />}
              </div>
            ))}
          </section>
        )}
        {tab === "proximos" && (
          <section className="card panel">
            {hasCreche(shop.businessTypes) && me.upcoming.length > 0 && (
              <h2 className="tutor-proximos-tit">Próximos dias{me.pets.length === 1 ? ` de ${me.pets[0]!.name}` : ""}</h2>
            )}
            {me.upcoming.length ? <ul className="tutor-list">{me.upcoming.map((a) => row(a, true))}</ul> : (
              <EmptyState icon="calendar" title="Nada agendado" text="Que tal marcar o próximo banho ou consulta?">
                <Link className="btn sm" href={link("agendar")}>Agendar</Link>
              </EmptyState>
            )}
            <p className="muted small">Cancelamentos pelo portal até {shop.cancelNoticeHours} horas antes do horário.</p>
          </section>
        )}

        {tab === "dia" && <TutorDiaAberto slug={slug} pets={me.pets} />}
        {tab === "diario" && <TutorDiary slug={slug} />}
        {tab === "calendario" && <TutorCalendario slug={slug} pets={me.pets} />}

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

        {tab === "mais" && (
          <section className="card panel tutor-mais" aria-label="Mais">
            <h2>Mais</h2>
            <ul className="tutor-list">
              <li>
                <button type="button" className="tutor-mais-item" onClick={() => setTab("endereco")}>
                  <span>
                    <strong>Endereço de busca</strong>
                    <small className="muted">
                      {me.client.pickupAddress ? me.client.pickupAddress : "Ainda não cadastrado"}
                    </small>
                  </span>
                  <Icon name="arrow" size={18} />
                </button>
              </li>
              <li>
                <button type="button" className="tutor-mais-item" onClick={() => setTab("avisos")}>
                  <span><strong>Mensagens</strong></span>
                  <Icon name="arrow" size={18} />
                </button>
              </li>
              <li>
                <button type="button" className="tutor-mais-item" onClick={() => setTab("historico")}>
                  <span><strong>Histórico</strong></span>
                  <Icon name="arrow" size={18} />
                </button>
              </li>
              <li>
                <button type="button" className="tutor-mais-item" onClick={() => setTab("atendimento")}>
                  <span><strong>Fale com a creche</strong></span>
                  <Icon name="arrow" size={18} />
                </button>
              </li>
            </ul>
          </section>
        )}

        {tab === "endereco" && (
          <section className="card panel tutor-endereco" aria-label="Endereço de busca">
            <button type="button" className="btn quiet tutor-voltar" onClick={() => setTab("mais")}>
              ← Mais
            </button>
            <h2>Endereço de busca</h2>
            <p className="muted">O carro da creche busca e entrega {me.pets.length === 1 ? me.pets[0]!.name : "seus pets"} aqui.</p>
            {!me.client.pickupAddress && (
              <p className="cr-alert warn" role="alert">
                <Icon name="alert" size={16} /> Sem endereço de busca: cadastre o seu para a creche buscar seus pets.
              </p>
            )}
            <label className="field">
              <span>Rua e número</span>
              <input
                className="input"
                maxLength={200}
                value={pickupDraft ?? me.client.pickupAddress}
                onChange={(e) => setPickupDraft(e.target.value)}
                placeholder="Ex.: Rua das Flores, 123"
              />
            </label>
            <p className="muted small">Só o motorista e a creche veem o endereço.</p>
            <p className="muted">A mudança vale a partir da próxima busca. A creche pode usar outro endereço só para um pet.</p>
            <button type="button" className="btn" disabled={pickupBusy || pickupDraft === null} onClick={() => void savePickup()}>
              {pickupBusy ? "Salvando..." : "Salvar endereço"}
            </button>
          </section>
        )}

        {tab === "historico" && (
          <section className="card panel">
            {me.past.length ? <ul className="tutor-list">{me.past.map((a) => row(a, false))}</ul> : <EmptyState icon="receipt" title="Sem histórico ainda" />}
          </section>
        )}

        {tab === "atendimento" && <TutorAtendimento slug={slug} shopName={shop.name} />}

        {hasCreche(shop.businessTypes) && (
          <nav className="tutor-bottom" aria-label="Portal do tutor">
            <button type="button" aria-current={tab === "proximos" ? "page" : undefined} onClick={() => setTab("proximos")}>
              <Icon name="hoje" size={22} /> Hoje
            </button>
            <Link href={link("portal/reservas")}>
              <Icon name="reservas" size={22} /> Reservar
            </Link>
            <button type="button" aria-current={tab === "pets" ? "page" : undefined} onClick={() => setTab("pets")}>
              <Icon name="paw" size={22} /> Meus pets
            </button>
            <button type="button" aria-current={tab === "mais" || tab === "endereco" || tab === "avisos" ? "page" : undefined} onClick={() => setTab("mais")}>
              <Icon name="menu" size={22} /> Mais
            </button>
          </nav>
        )}

        {/* PET-9: convite de instalação do app, visível só para quem já entrou. */}
        <InstallApp />
      </section>
    </PortalFrame>
  );
}

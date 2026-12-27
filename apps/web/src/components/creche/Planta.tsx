"use client";

import { ROOM_KIND_LABEL, STAY_KINDS, TURMA_LABEL, type Hoje, type HojePet, type PlantaRoom } from "@petsystem/contracts";
import Link from "next/link";
import { useState } from "react";
import { PlantaConfigDrawer } from "./PlantaConfig";
import { splitArrivals } from "./Quadro";
import { CardServico, servicoDeLinha } from "@/components/CardServico";
import { DogBySize, GuideRail, PetPortrait, ServiceIcon, TURMA_SCALE, type ServiceKind, type Turma } from "@/components/design";
import { Icon } from "@/components/Icon";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { buildPlanta, countText, type RoomView } from "@/lib/planta";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const MAX_SPOTS = 24;

const serviceOfRoom = (r: PlantaRoom): ServiceKind | null =>
  r.kind === "hotel" ? "hotel" : r.kind === "banho" ? "banho" : r.kind === "patio" || r.kind === "turma" ? "creche" : null;

const turmasText = (r: PlantaRoom) =>
  r.turmas.length ? r.turmas.map((t) => TURMA_LABEL[t]).join(" e ") : ROOM_KIND_LABEL[r.kind];

/** Linha de situação do pet, sempre escrita (cor nunca é o único sinal). */
const petLine = (p: HojePet) => {
  const parts = [p.vaccine.state === "vencida" ? "Vacina vencida" : `chegou ${p.arrivedAt ?? p.time}`];
  if (p.bath) parts.push(`banho ${p.bath.replace(":", "h")}`);
  return parts.join(" · ");
};

function PetSpot({
  pet,
  selected,
  onPick,
  readOnly,
  roomName,
}: {
  pet: HojePet;
  selected: boolean;
  onPick?: (p: HojePet) => void;
  readOnly: boolean;
  roomName: string;
}) {
  const alert = pet.vaccine.state === "vencida";
  const body = (
    <CardServico
      servico={servicoDeLinha(pet.line) ?? "creche"}
      tamanho="casa"
      nome={pet.petName}
      {...(alert ? { aviso: { texto: "Vacina vencida", tom: "erro" as const } } : { situacao: petLine(pet) })}
      retrato={<PetPortrait name={pet.petName} id={pet.petId} breed={pet.breed} {...(pet.species ? { species: pet.species } : {})} size={30} />}
    />
  );
  if (!onPick || readOnly) return <li className="planta-pet">{body}</li>;
  return (
    <li className="planta-pet">
      <button
        type="button"
        className="planta-pet-btn"
        aria-pressed={selected}
        aria-label={`${pet.petName}, ${roomName}${alert ? ", vacina vencida" : ""}. Toque e depois no cômodo de destino`}
        onClick={() => onPick(pet)}
      >
        {body}
      </button>
    </li>
  );
}

/** Lugar sem ninguém; com `guardado`, o lugar é de quem ainda vem ou está na recepção (nome e situação escritos). */
function Vago({ turma, guardado }: { turma: Turma; guardado?: { name: string; text: string } }) {
  return (
    <li className="planta-vago" data-named={guardado ? "1" : undefined}>
      <span aria-hidden="true">
        <DogBySize turma={turma} height={Math.round(58 * TURMA_SCALE[turma])} silhouette />
      </span>
      {guardado && (
        <span className="planta-guardado">
          <strong>{guardado.name}</strong>
          <small>{guardado.text}</small>
        </span>
      )}
    </li>
  );
}

function Banheira({
  pet,
  selected = false,
  onPick,
  readOnly = true,
}: {
  pet?: HojePet;
  selected?: boolean;
  onPick?: (p: HojePet) => void;
  readOnly?: boolean;
}) {
  const nome = pet?.petName;
  const alert = pet?.vaccine.state === "vencida";
  return (
    <li className={`planta-banheira${nome ? " cheia" : ""}`}>
      <svg width="66" height="44" viewBox="0 0 66 44" aria-hidden="true">
        {nome && (
          <>
            <circle cx="21" cy="13" r="3.5" fill="var(--surface)" stroke="var(--svc-banho)" strokeWidth="1.8" />
            <circle cx="35" cy="10" r="4" fill="var(--surface)" stroke="var(--svc-banho)" strokeWidth="1.8" />
            <circle cx="50" cy="13" r="3.5" fill="var(--surface)" stroke="var(--svc-banho)" strokeWidth="1.8" />
          </>
        )}
        <path d="M12 38 L10 43 M54 38 L56 43" stroke="var(--svc-banho)" strokeWidth="4" fill="none" />
        <path d="M1 13 H65 V18 H62 C62 33 57 39 48 39 H18 C9 39 4 33 4 18 H1 Z" fill="var(--svc-banho)" />
      </svg>
      {pet && onPick && !readOnly ? (
        <button
          type="button"
          className="planta-pet-btn"
          aria-pressed={selected}
          aria-label={`${pet.petName}, Banho${alert ? ", vacina vencida" : ""}. Toque e depois no cômodo de destino`}
          onClick={() => onPick(pet)}
        >
          <CardServico
            servico="banho"
            tamanho="casa"
            nome={pet.petName}
            {...(alert ? { aviso: { texto: "Vacina vencida", tom: "erro" as const } } : { situacao: petLine(pet) })}
          />
        </button>
      ) : pet ? (
        <CardServico
          servico="banho"
          tamanho="casa"
          nome={pet.petName}
          {...(alert ? { aviso: { texto: "Vacina vencida", tom: "erro" as const } } : { situacao: petLine(pet) })}
        />
      ) : (
        <span>Livre</span>
      )}
    </li>
  );
}

function Casinha({ pet, readOnly, selected, onPick }: { pet?: HojePet; readOnly: boolean; selected: boolean; onPick: (p: HojePet) => void }) {
  return (
    <li className={`planta-casinha${pet ? " cheia" : ""}`}>
      <svg width="82" height="72" viewBox="0 0 82 72" aria-hidden="true">
        <path
          d="M41 0 L81 30 L75 36 L73 34 V66 H9 V34 L7 36 L1 30 Z"
          fill={pet ? "var(--svc-hotel)" : "var(--line-strong)"}
        />
        <path d="M20 66 V42 C20 20 62 20 62 42 V66 Z" fill={pet ? "var(--svc-hotel-soft)" : "var(--surface)"} />
      </svg>
      {pet ? (
        <PetSpot pet={pet} selected={selected} onPick={onPick} readOnly={readOnly} roomName="Hotel" />
      ) : (
        <span className="planta-livre">Livre</span>
      )}
    </li>
  );
}

function Comodo({
  view,
  open,
  mover,
  selectedId,
  readOnly,
  onOpen,
  onPick,
  onMoveHere,
}: {
  view: RoomView;
  open: boolean;
  mover: HojePet | null;
  selectedId: string | null;
  readOnly: boolean;
  onOpen: () => void;
  onPick: (p: HojePet) => void;
  onMoveHere: () => void;
}) {
  const { room } = view;
  const svc = serviceOfRoom(room);
  const stay = STAY_KINDS.includes(room.kind);
  const dogTurma: Turma = ((room.turmas[0] && TURMA_LABEL[room.turmas[0]]) as Turma | undefined) ?? "Médios";
  const spots = Math.min(MAX_SPOTS, view.capacity ?? 0);
  const guardados = view.reserved.slice(0, Math.max(0, spots - view.pets.length));
  const empties = Math.max(0, spots - view.pets.length - guardados.length);
  const here = !!mover && view.pets.some((p) => p.appointmentId === mover.appointmentId);
  return (
    <section className={`planta-comodo k-${room.kind}${open ? " aberto" : ""}`} aria-label={room.name}>
      <header className={open ? "placa" : undefined}>
        <button type="button" className="planta-nome" aria-pressed={open} onClick={onOpen}>
          {svc && <ServiceIcon service={svc} size={20} />}
          <span>{room.name}</span>
        </button>
        {stay && <span className="planta-conta">{countText(view)}</span>}
        {view.over > 0 && (
          <span className="planta-over">
            <Icon name="alert" size={14} /> {view.over} acima do limite
          </span>
        )}
      </header>
      {stay && mover && !readOnly && !here && (
        <button type="button" className="btn planta-levar" onClick={onMoveHere}>
          Levar {mover.petName} para {room.name}
        </button>
      )}
      {room.kind === "banho" ? (
        <ul className="planta-lista k-banho-lista">
          {view.pets.map((p) => (
            <Banheira key={p.appointmentId} pet={p} selected={selectedId === p.appointmentId} onPick={onPick} readOnly={readOnly} />
          ))}
          {Array.from({ length: Math.max(0, Math.min(6, view.capacity ?? 0) - view.pets.length) }, (_, i) => (
            <Banheira key={`v${i}`} />
          ))}
        </ul>
      ) : room.kind === "hotel" ? (
        <ul className="planta-lista k-hotel-lista">
          {view.pets.map((p) => (
            <Casinha key={p.appointmentId} pet={p} readOnly={readOnly} selected={selectedId === p.appointmentId} onPick={onPick} />
          ))}
          {Array.from({ length: Math.min(MAX_SPOTS, Math.max(0, (view.capacity ?? 0) - view.pets.length)) }, (_, i) => (
            <Casinha key={`v${i}`} readOnly={readOnly} selected={false} onPick={onPick} />
          ))}
        </ul>
      ) : room.kind === "consultorio" ? (
        <div className="planta-consultorio" aria-hidden="true">
          <svg width="70" height="64" viewBox="0 0 70 64">
            <path d="M30 0 H42 V10 H52 V22 H42 V32 H30 V22 H20 V10 H30 Z" fill="var(--line-strong)" />
            <rect x="2" y="44" width="66" height="8" rx="3" fill="var(--muted)" />
            <path d="M12 52 V64 M58 52 V64" stroke="var(--muted)" strokeWidth="4" />
          </svg>
        </div>
      ) : room.kind === "recepcao" ? null : (
        <ul className="planta-lista">
          {view.pets.map((p) => (
            <PetSpot key={p.appointmentId} pet={p} selected={selectedId === p.appointmentId} onPick={onPick} readOnly={readOnly} roomName={room.name} />
          ))}
          {guardados.map((g) => (
            <Vago key={g.pet.appointmentId} turma={dogTurma} guardado={{ name: g.pet.petName, text: g.text }} />
          ))}
          {Array.from({ length: empties }, (_, i) => (
            <Vago key={`v${i}`} turma={dogTurma} />
          ))}
        </ul>
      )}
      {stay && view.pets.length === 0 && <p className="planta-vazio">Ninguém aqui agora.</p>}
    </section>
  );
}

function Recepcao({ prontos, porta, withRoom }: { prontos: HojePet[]; porta: HojePet[]; withRoom: PlantaRoom | null }) {
  const group = (title: string, pets: HojePet[], tone: string) => (
    <div className={`planta-zona ${tone}`}>
      <h3>
        {title} <small>{pets.length}</small>
      </h3>
      {pets.length === 0 ? (
        <p className="planta-vazio">Ninguém.</p>
      ) : (
        <ul className="planta-lista">
          {pets.map((p) => (
            <PetSpot key={p.appointmentId} pet={p} selected={false} readOnly roomName="recepção" />
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <section className="planta-comodo k-recepcao" aria-label={withRoom?.name ?? "Na porta e prontos"}>
      <header>
        <span className="planta-nome static">{withRoom?.name ?? "Porta e saída"}</span>
      </header>
      <div className="planta-zonas">
        {group("Prontos para sair", prontos, "prontos")}
        {group("Na porta, esperando", porta, "porta")}
      </div>
    </section>
  );
}

export function Planta({
  data,
  onChanged,
  onGoQuadro,
}: {
  data: Hoje;
  onChanged: (msg: string) => void;
  onGoQuadro: () => void;
}) {
  const toast = useToast();
  const { can } = useSession();
  const { caminho, porta } = splitArrivals(data);
  const planta = buildPlanta(data, porta);
  const readOnly = data.isToday === false;
  const [picked, setPicked] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [config, setConfig] = useState(false);
  const [busy, setBusy] = useState(false);

  const stayViews = planta.rooms.filter((v) => STAY_KINDS.includes(v.room.kind));
  const everyone = [...planta.rooms.flatMap((v) => v.pets), ...planta.soltos];
  const mover = everyone.find((p) => p.appointmentId === picked) ?? null;
  const openView = planta.rooms.find((v) => v.room.key === openKey) ?? stayViews[0] ?? null;
  const reception = planta.rooms.find((v) => v.room.kind === "recepcao")?.room ?? null;

  const where = (p: HojePet) => planta.rooms.find((v) => v.pets.includes(p))?.room.name ?? "";

  async function moveTo(p: HojePet, roomKey: string | null, roomName: string) {
    if (busy) return;
    setBusy(true);
    try {
      await crecheApi.moveRoom(p.appointmentId, roomKey);
      setPicked(null);
      onChanged(`${p.petName} foi para ${roomName}.`);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const pick = (p: HojePet) => setPicked((cur) => (cur === p.appointmentId ? null : p.appointmentId));
  const select = (p: HojePet) => (
    <select
      className="input planta-select"
      aria-label={`Levar ${p.petName} para`}
      disabled={readOnly || busy}
      value={planta.rooms.find((v) => v.pets.includes(p))?.room.key ?? ""}
      onChange={(e) => {
        const r = stayViews.find((v) => v.room.key === e.target.value);
        if (r) void moveTo(p, r.room.key, r.room.name);
      }}
    >
      {!planta.rooms.some((v) => v.pets.includes(p)) && <option value="">Sem cômodo</option>}
      {stayViews.map((v) => (
        <option key={v.room.key} value={v.room.key}>
          {v.room.name}
        </option>
      ))}
    </select>
  );

  const free = openView?.free ?? null;
  return (
    <div className="planta" data-testid="planta">
      <div className="planta-cab">
        <h2>Onde está cada pet</h2>
        <ul className="planta-legenda">
          <li>
            <PetPortrait name="Lola" size={22} /> está aqui
          </li>
          <li>
            <DogBySize turma="Médios" height={20} silhouette /> lugar livre
          </li>
          <li>
            <DogBySize turma="Médios" height={20} silhouette /> com nome: lugar guardado
          </li>
        </ul>
        <div className="planta-acoes">
          {can("manageShop") && (
            <button type="button" className="btn ghost planta-config" onClick={() => setConfig(true)}>
              <Icon name="settings" size={18} /> Configurar cômodos
            </button>
          )}
        </div>
      </div>
      {readOnly && <p className="planta-aviso">A planta mostra o dia de hoje. Para outro dia, use o Quadro.</p>}
      {mover && !readOnly && (
        <p className="planta-dica" role="status">
          {mover.petName} escolhido. Toque no cômodo de destino. <button type="button" className="quadro-link" onClick={() => setPicked(null)}>Cancelar</button>
        </p>
      )}
      {openView && <h2 className="planta-ficha-t planta-ficha-t-topo">Cômodo aberto</h2>}
      <GuideRail />
      <div className="planta-corpo">
        <div className="planta-casa">
          {planta.rooms
            .filter((v) => v.room.kind !== "recepcao")
            .map((v) => (
              <Comodo
                key={v.room.key}
                view={v}
                open={openView?.room.key === v.room.key}
                mover={mover}
                selectedId={picked}
                readOnly={readOnly}
                onOpen={() => setOpenKey(v.room.key)}
                onPick={pick}
                onMoveHere={() => mover && void moveTo(mover, v.room.key, v.room.name)}
              />
            ))}
          {planta.soltos.length > 0 && (
            <section className="planta-comodo k-soltos" aria-label="Sem cômodo">
              <header>
                <span className="planta-nome static">Sem cômodo</span>
                <span className="planta-conta">{planta.soltos.length} {planta.soltos.length === 1 ? "pet" : "pets"}</span>
              </header>
              <p className="planta-vazio">Sem turma ou sem cômodo para a turma. Toque no pet e escolha o destino.</p>
              <ul className="planta-lista">
                {planta.soltos.map((p) => (
                  <PetSpot key={p.appointmentId} pet={p} selected={picked === p.appointmentId} onPick={pick} readOnly={readOnly} roomName="sem cômodo" />
                ))}
              </ul>
            </section>
          )}
          <Recepcao prontos={planta.prontos} porta={planta.porta} withRoom={reception} />
        </div>

        {openView && (
          <aside className="planta-ficha" aria-label={`Cômodo aberto: ${openView.room.name}`}>
            <h2 className="planta-ficha-t planta-ficha-t-lado">Cômodo aberto</h2>
            <div className="planta-papel">
              <div className="planta-papel-topo">
                <div>
                  <h3>{openView.room.name}</h3>
                  {free !== null && (
                    <p className="planta-cabem">{free === 0 ? "Lotado" : `Cabem mais ${free}`}</p>
                  )}
                </div>
                {STAY_KINDS.includes(openView.room.kind) && (
                  <span className="planta-papel-caes" aria-hidden="true">
                    {(openView.room.turmas.length ? openView.room.turmas : ["medios" as const]).slice(0, 2).map((t) => {
                      const turma = TURMA_LABEL[t] as Turma;
                      return <DogBySize key={t} turma={turma} height={Math.round(58 * TURMA_SCALE[turma])} />;
                    })}
                  </span>
                )}
              </div>
              <p className="planta-sub">{turmasText(openView.room)}</p>
              {openView.pets.length === 0 ? (
                <p className="planta-vazio">Ninguém no {openView.room.name} agora.</p>
              ) : (
                <ul className="planta-ficha-lista">
                  {openView.pets.map((p) => (
                    <li key={p.appointmentId}>
                      <PetPortrait name={p.petName} id={p.petId} breed={p.breed} {...(p.species ? { species: p.species } : {})} size={40} />
                      <span>
                        <strong>{p.petName}</strong>
                        <small>{petLine(p)}</small>
                      </span>
                      {moving && select(p)}
                    </li>
                  ))}
                </ul>
              )}
              {!readOnly && openView.pets.length > 0 && (
                <button type="button" className="btn planta-mover" aria-pressed={moving} onClick={() => setMoving((m) => !m)}>
                  <Icon name="arrow" size={18} /> Mover pets do {openView.room.name.toLowerCase()}
                </button>
              )}
              <Link className="quadro-link" href="/app/diario/">
                Escrever no diário da turma
              </Link>
            </div>
          </aside>
        )}
      </div>

      <div className="planta-rua">
        {data.van && (
          <section aria-labelledby="pl-van" className="planta-van">
            <svg className="planta-van-img" width="150" height="70" viewBox="0 0 150 70" aria-hidden="true">
              <path d="M4 8 H98 V54 H4 Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
              <path d="M98 20 H120 L146 40 V54 H98 Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
              <rect x="14" y="16" width="64" height="22" rx="4" fill="var(--line)" stroke="var(--ink)" strokeWidth="2.5" />
              <circle cx="36" cy="58" r="9" fill="var(--ink)" />
              <circle cx="118" cy="58" r="9" fill="var(--ink)" />
            </svg>
            <div>
              <h3 id="pl-van">Van do dia</h3>
              <p>
                {data.van.pets} {data.van.pets === 1 ? "pet" : "pets"}
                {data.van.seats !== null ? ` de ${data.van.seats} lugares` : ""}
              </p>
              {data.van.names.length > 0 && <p>{data.van.names.join(", ")}</p>}
            </div>
          </section>
        )}
        <section aria-labelledby="pl-cam">
          <h3 id="pl-cam">
            A caminho <small>{caminho.length}</small>
          </h3>
          <p>{caminho.length === 0 ? "Ninguém a caminho." : caminho.map((p) => `${p.petName} ${p.time.replace(":", "h")}`).join(", ")}</p>
          <button type="button" className="quadro-link" onClick={onGoQuadro}>
            Ver no quadro
          </button>
        </section>
      </div>

      <section className="planta-todos" aria-labelledby="pl-todos">
        <h2 id="pl-todos">Todos os pets por cômodo</h2>
        {everyone.length === 0 ? (
          <p className="planta-vazio">Ninguém na casa agora.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Pet</th>
                <th scope="col">Cômodo</th>
                <th scope="col">Levar para</th>
              </tr>
            </thead>
            <tbody>
              {everyone.map((p) => (
                <tr key={p.appointmentId}>
                  <th scope="row">{p.petName}</th>
                  <td>{where(p) || "Sem cômodo"}</td>
                  <td>{select(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Monta só aberto: cada abertura parte do que está valendo agora. */}
      {config && (
        <PlantaConfigDrawer
          open
          rooms={data.planta?.rooms ?? []}
          custom={!!data.planta?.custom}
          onClose={() => setConfig(false)}
          onSaved={(msg) => {
            setConfig(false);
            setOpenKey(null);
            onChanged(msg);
          }}
        />
      )}
    </div>
  );
}

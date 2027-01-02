"use client";

import { fold } from "@/lib/search";
import type { Client, DiaryConfig, DiaryMoment, DiaryPost, DiaryPostPet, DiarySettings } from "@petsystem/contracts";
import { checkAudioLimit, checkDiaryLimits, DIARY_MOMENT_CONFIG_KEY, DIARY_MOMENT_LABELS, DIARY_MOMENTS, formatBytes } from "@petsystem/contracts";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AudioRecorder } from "@/components/app/AudioRecorder";
import { Folha } from "@/components/creche/Folha";
import { PetPortrait } from "@/components/design";
import { dayTitleDiario, groupByDay, horaDoPost, MediaGrid } from "@/components/DiaryMedia";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { EmptyState, Skeletons } from "@/components/ui";
import { clientsApi, diaryApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

/** Recusa no próprio app, antes de enviar: mesma regra e mesma mensagem da API. */
export const checkFiles = (files: File[], limits: DiarySettings["limits"]): string | null =>
  checkDiaryLimits(files.map((f) => ({ size: f.size, contentType: f.type })), limits);

type PetOption = { id: string; name: string; tutor: string; tutorId: string; species?: string; breed?: string };

/** Dia de hoje no aparelho, AAAA-MM-DD. */
const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Três pontos do post (44 x 44): "Tirar pet do post" e "Apagar post" saem do cartão e vêm para cá. */
function MenuDoPost({ post, onUntag, onDelete }: { post: DiaryPost; onUntag: (pet: DiaryPostPet) => void; onDelete: () => void }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: Event) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);
  const escolher = (acao: () => void) => () => {
    setAberto(false);
    acao();
  };
  return (
    <div className="diary-menu" ref={raiz}>
      <button type="button" className="icon-btn diary-mais" aria-label="Mais ações do post" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {aberto && (
        <ul className="diary-menu-lista" role="menu">
          {post.pets.map((pet) => (
            <li key={pet.id} role="none">
              <button type="button" role="menuitem" onClick={escolher(() => onUntag(pet))}>
                <Icon name="close" size={16} /> <span>Tirar {pet.name} do post</span>
              </button>
            </li>
          ))}
          <li role="none">
            <button type="button" role="menuitem" className="perigo" onClick={escolher(onDelete)}>
              <Icon name="trash" size={16} /> <span>Apagar post</span>
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

export function DiaryBoard({ startNew = false }: { startNew?: boolean } = {}) {
  const toast = useToast();
  const [posts, setPosts] = useState<DiaryPost[] | null>(null);
  const [settings, setSettings] = useState<DiarySettings | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [newOpen, setNewOpen] = useState(startNew);
  const [newKey, setNewKey] = useState(0);
  const [toDelete, setToDelete] = useState<DiaryPost | null>(null);
  const [toUntag, setToUntag] = useState<{ post: DiaryPost; pet: { id: string; name: string } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [hoje] = useState(hojeLocal);

  const load = useCallback(
    () =>
      diaryApi.list().then(
        (list) => {
          setLoadError("");
          setPosts(list);
        },
        (e) => {
          setLoadError(friendly(e));
          toast(friendly(e), "error");
        },
      ),
    [toast],
  );
  useEffect(() => {
    void load();
    diaryApi.settings().then(setSettings, () => undefined);
    clientsApi.list("").then(setClients, () => undefined);
  }, [load]);

  // Erro daqui volta para o próprio campo de texto do áudio (o AudioClip mostra a mensagem junto).
  async function editTranscript(mediaId: string, text: string) {
    try {
      await diaryApi.editTranscript(mediaId, text);
    } catch (e) {
      throw new Error(friendly(e));
    }
    toast("Texto do áudio corrigido.");
    await load();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await diaryApi.remove(toDelete.id);
      toast("Post apagado.");
      setToDelete(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmUntag() {
    if (!toUntag) return;
    setBusy(true);
    try {
      const res = await diaryApi.removePet(toUntag.post.id, toUntag.pet.id);
      toast(res.postDeleted ? "Era o último pet: o post foi apagado." : `${toUntag.pet.name} saiu do post.`);
      setToUntag(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const groups = posts ? groupByDay(posts) : [];
  const limits = settings?.limits;
  const fecharNovo = useCallback(() => setNewOpen(false), []);
  // O formulário começa limpo a cada abertura. Trocar a chave ao abrir (e não ao fechar) deixa a
  // folha fechar com open=false, e o estado do Voltar volta ao histórico.
  const abrirNovo = () => {
    setNewKey((k) => k + 1);
    setNewOpen(true);
  };
  const envioDesligado = settings?.available === false;

  return (
    <div className="diary">
      <header className="diary-head">
        <div>
          <h2>Diário</h2>
          <p className="muted">Os tutores veem os posts dos pets deles.</p>
        </div>
        {!envioDesligado && (
          <button className="btn" onClick={abrirNovo}>
            <Icon name="plus" size={16} /> Novo post
          </button>
        )}
      </header>
      {envioDesligado && (
        <p className="ficha-aviso atencao diary-aviso" role="status">
          <Icon name="alert" size={18} />
          <span>Envio de fotos desligado nesta creche. Fale com a We Tech para ligar.</span>
        </p>
      )}

      {!posts && loadError && (
        <EmptyState icon="camera" title="Não deu para carregar o diário" text={loadError}>
          <button className="btn sm" onClick={() => void load()}>Tentar de novo</button>
        </EmptyState>
      )}
      {!posts && !loadError && <Skeletons count={3} height={160} />}
      {posts && groups.length === 0 && (
        <EmptyState icon="camera" iconSize={48} title="Nenhum post ainda" text={envioDesligado ? "Os posts dos pets aparecem aqui." : "Suba as fotos e vídeos do dia e marque os pets."}>
          {!envioDesligado && <button className="btn sm" onClick={abrirNovo}>Novo post</button>}
        </EmptyState>
      )}
      {groups.map((g) => (
        <section key={g.day} className="diary-day" aria-label={dayTitleDiario(g.day, hoje)}>
          <h3 className="diary-day-title">{dayTitleDiario(g.day, hoje)}</h3>
          {g.posts.map((p) => (
            <article key={p.id} className="card panel diary-post">
              <MediaGrid media={p.media} onEditTranscript={editTranscript} />
              {p.moment && <span className="chip-static diary-momento">{DIARY_MOMENT_LABELS[p.moment]}</span>}
              {p.caption && <p className="diary-caption">{p.caption}</p>}
              <ul className="diary-pets" aria-label="Pets marcados">
                {p.pets.map((pet) => (
                  <li key={pet.id} className="diary-pet">
                    <PetPortrait name={pet.name} id={pet.id} species={pet.species} breed={pet.breed} size={26} />
                    <span>{pet.name}</span>
                  </li>
                ))}
              </ul>
              <footer className="diary-foot">
                <small className="diary-autor">
                  {p.origin === "instagram" ? "Do Instagram, marcado por " : ""}
                  {p.author}
                  {p.origin === "instagram" ? " " : ", "}às {horaDoPost(p.createdAt)}
                </small>
                <MenuDoPost post={p} onUntag={(pet) => setToUntag({ post: p, pet })} onDelete={() => setToDelete(p)} />
              </footer>
            </article>
          ))}
        </section>
      ))}

      {limits && (
        <NewPost
          key={newKey}
          open={newOpen}
          limits={limits}
          clients={clients}
          transcricao={Boolean(settings?.transcription.available && settings.transcription.enabled && settings.config?.audioTranscribe !== false)}
          config={settings?.config}
          onClose={fecharNovo}
          onDone={async () => {
            fecharNovo();
            toast("Post publicado no diário.");
            await load();
          }}
        />
      )}

      <Modal
        open={toDelete !== null}
        title="Apagar este post?"
        onClose={() => setToDelete(null)}
        footer={
          <>
            <button className="btn quiet" onClick={() => setToDelete(null)}>Cancelar</button>
            <button className="btn danger" onClick={confirmDelete} disabled={busy}>{busy ? "Apagando..." : "Apagar post"}</button>
          </>
        }
      >
        {toDelete && (
          <div className="diary-delete">
            <MediaGrid media={toDelete.media} small />
            <p>
              As {toDelete.media.length} {toDelete.media.length === 1 ? "mídia sai" : "mídias saem"} do diário de {toDelete.pets.map((p) => p.name).join(", ")} e do armazenamento. Não dá para desfazer.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={toUntag !== null}
        title={toUntag ? `Tirar ${toUntag.pet.name} do post?` : ""}
        onClose={() => setToUntag(null)}
        footer={
          <>
            <button className="btn quiet" onClick={() => setToUntag(null)}>Cancelar</button>
            <button className="btn danger" onClick={confirmUntag} disabled={busy}>{busy ? "Tirando..." : "Tirar do post"}</button>
          </>
        }
      >
        {toUntag && (
          <p>
            {toUntag.post.pets.length > 1
              ? `O post continua no diário dos outros pets marcados. ${toUntag.pet.name} deixa de ver essas fotos e vídeos.`
              : `${toUntag.pet.name} é o último pet marcado: o post inteiro e os arquivos serão apagados.`}
          </p>
        )}
      </Modal>
    </div>
  );
}

const LEGENDA_MAX = 300;

/** Novo post, em folha (ESTILO-A4, seção 7): miniaturas de 80 px, lista de pets de 58 px e "Publicar para N tutores". */
function NewPost({
  open,
  limits,
  clients,
  transcricao,
  config,
  onClose,
  onDone,
}: {
  open: boolean;
  /** PET-236: o que a creche ligou; momento ou áudio desligado não é oferecido. */
  config?: DiaryConfig;
  /** A creche ligou a transcrição e o servidor tem a chave (PET-234). */
  transcricao: boolean;
  limits: DiarySettings["limits"];
  clients: Client[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [audio, setAudio] = useState<File | null>(null);
  const [petIds, setPetIds] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [moment, setMoment] = useState<DiaryMoment | null>(null);
  const [q, setQ] = useState("");
  const [errFotos, setErrFotos] = useState("");
  const [errPets, setErrPets] = useState("");
  const [errEnvio, setErrEnvio] = useState("");
  const [saving, setSaving] = useState(false);

  const options = useMemo<PetOption[]>(
    () => clients.flatMap((c) => c.pets.map((p) => ({ id: p.id, name: p.name, tutor: c.name, tutorId: c.id, species: p.species, breed: p.breed }))),
    [clients],
  );
  const shown = options.filter((o) => fold(`${o.name} ${o.tutor}`).includes(fold(q)));
  const problem = files.length > 0 ? checkFiles(files, limits) : null;
  const problemaAudio = audio ? checkAudioLimit(audio.size, limits) : null;
  const tutores = new Set(options.filter((o) => petIds.includes(o.id)).map((o) => o.tutorId)).size;
  const previas = useMemo(
    () => files.map((f) => (f.type.startsWith("image/") && typeof URL.createObjectURL === "function" ? URL.createObjectURL(f) : "")),
    [files],
  );
  useEffect(() => () => previas.forEach((u) => u && URL.revokeObjectURL(u)), [previas]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrEnvio("");
    // Sem foto ou sem pet o botão continua ativo: a mensagem aparece junto do campo que falta.
    const semFoto = files.length === 0 && !audio ? "Escolha pelo menos uma foto ou vídeo para publicar." : "";
    const semPet = petIds.length === 0 ? "Marque pelo menos um pet." : "";
    setErrFotos(semFoto);
    setErrPets(semPet);
    if (semFoto || semPet || problem || problemaAudio) return;
    setSaving(true);
    try {
      await diaryApi.create(files, petIds, caption.trim(), moment, audio);
      await onDone();
    } catch (err) {
      setErrEnvio(friendly(err));
      setSaving(false);
    }
  }

  return (
    <Folha
      open={open}
      titulo="Novo post"
      onClose={onClose}
      dirty={files.length > 0 || audio !== null || petIds.length > 0 || caption.trim().length > 0 || moment !== null}
      footer={
        <button type="submit" form="novo-post" className="btn" disabled={saving}>
          {saving ? "Enviando..." : tutores > 0 ? `Publicar para ${tutores} ${tutores === 1 ? "tutor" : "tutores"}` : "Publicar"}
        </button>
      }
    >
      <form id="novo-post" className="diary-form" onSubmit={submit} noValidate>
        <section className="ficha-secao">
          <div className="diary-sec-topo">
            <h4>Fotos e vídeos</h4>
            <span className="diary-sec-nota">{files.length} de {limits.maxPerPost}</span>
          </div>
          <ul className="diary-thumbs">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="diary-thumb" title={f.name}>
                {previas[i] ? <img src={previas[i]} alt={`Prévia de ${f.name}`} /> : <span className="diary-thumb-video"><Icon name="camera" size={22} /><small>{f.type.startsWith("video/") ? "Vídeo" : "Arquivo"}</small></span>}
                <button
                  type="button"
                  className="diary-thumb-x"
                  aria-label={`Tirar ${f.name}`}
                  onClick={() => {
                    setFiles(files.filter((_, j) => j !== i));
                    setErrFotos("");
                  }}
                >
                  <span aria-hidden="true"><Icon name="close" size={14} /></span>
                </button>
              </li>
            ))}
            {files.length < limits.maxPerPost && (
              <>
                <li className="diary-thumb-mais">
                  <label className="diary-thumb-add">
                    <Icon name="camera" size={22} />
                    <span>Câmera</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      capture="environment"
                      aria-label="Tirar foto ou gravar vídeo"
                      onChange={(e) => {
                        setFiles([...files, ...Array.from(e.target.files ?? [])]);
                        e.target.value = "";
                        setErrFotos("");
                      }}
                    />
                  </label>
                </li>
                <li className="diary-thumb-mais">
                  <label className="diary-thumb-add">
                    <Icon name="plus" size={22} />
                    <span>Galeria</span>
                    <input
                      type="file"
                      multiple
                      aria-label="Fotos e vídeos"
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
                      onChange={(e) => {
                        setFiles([...files, ...Array.from(e.target.files ?? [])]);
                        e.target.value = "";
                        setErrFotos("");
                      }}
                    />
                  </label>
                </li>
              </>
            )}
          </ul>
          <small className="muted diary-ajuda">Até {limits.maxPerPost} mídias; foto de até {formatBytes(limits.maxPhotoBytes)} e vídeo de até {formatBytes(limits.maxVideoBytes)}.</small>
          {(problem || errFotos) && <p className="error" role="alert">{problem ?? errFotos}</p>}
        </section>

        {config?.audioRecord !== false && (
          <AudioRecorder
            audio={audio}
            onChange={(f) => {
              setAudio(f);
              setErrFotos("");
            }}
            transcricao={transcricao}
            problema={problemaAudio}
          />
        )}

        <section className="ficha-secao">
          <div className="diary-sec-topo">
            <h4>Quem aparece</h4>
            <span className="diary-sec-nota">{petIds.length} {petIds.length === 1 ? "marcado" : "marcados"}</span>
          </div>
          {petIds.length > 0 && (
            <ul className="diary-chips" aria-label="Pets marcados">
              {options
                .filter((o) => petIds.includes(o.id))
                .map((o) => (
                  <li key={o.id}>
                    <button type="button" className="diary-chip" aria-label={`Tirar ${o.name} da marcação`} onClick={() => setPetIds(petIds.filter((id) => id !== o.id))}>
                      <PetPortrait name={o.name} id={o.id} species={o.species} breed={o.breed} size={26} />
                      <span>{o.name}</span>
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                ))}
            </ul>
          )}
          <label className="diary-busca">
            <Icon name="search" size={18} />
            <input type="search" placeholder="Buscar pet ou tutor" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar pet ou tutor" />
          </label>
          <ul className="diary-pick">
            {shown.map((o) => (
              <li key={o.id}>
                <label>
                  <PetPortrait name={o.name} id={o.id} species={o.species} breed={o.breed} size={40} />
                  <span className="diary-pick-txt">
                    <b>{o.name}</b>
                    <small>{o.tutor}</small>
                  </span>
                  <input
                    type="checkbox"
                    aria-label={`${o.name}, de ${o.tutor}`}
                    checked={petIds.includes(o.id)}
                    onChange={(e) => {
                      setPetIds(e.target.checked ? [...petIds, o.id] : petIds.filter((id) => id !== o.id));
                      setErrPets("");
                    }}
                  />
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="diary-pick-vazio">Nenhum pet encontrado.</li>}
          </ul>
          {errPets && <p className="error" role="alert">{errPets}</p>}
        </section>

        <section className="ficha-secao">
          <div className="diary-sec-topo">
            <h4>Momento</h4>
            <span className="diary-sec-nota">opcional</span>
          </div>
          <ul className="diary-chips" aria-label="Momento do dia">
            {DIARY_MOMENTS.filter((m) => !config || config[DIARY_MOMENT_CONFIG_KEY[m]]).map((m) => (
              <li key={m}>
                <button type="button" className="chip" aria-pressed={moment === m} onClick={() => setMoment(moment === m ? null : m)}>
                  {DIARY_MOMENT_LABELS[m]}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="ficha-secao">
          <div className="diary-sec-topo">
            <h4>Legenda</h4>
            <span className="diary-sec-nota">opcional</span>
          </div>
          <textarea className="input" rows={3} maxLength={LEGENDA_MAX} value={caption} onChange={(e) => setCaption(e.target.value)} aria-label="Legenda" />
          <small className="diary-contador">{caption.length} de {LEGENDA_MAX}</small>
        </section>

        {errEnvio && <p className="error" role="alert">{errEnvio}</p>}
      </form>
    </Folha>
  );
}

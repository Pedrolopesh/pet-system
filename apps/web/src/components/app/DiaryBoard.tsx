"use client";

import { fold } from "@/lib/search";
import type { Client, DiaryPost, DiarySettings } from "@petsystem/contracts";
import { checkDiaryLimits, formatBytes } from "@petsystem/contracts";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { dayTitle, groupByDay, MediaGrid } from "@/components/DiaryMedia";
import { Modal } from "@/components/Modal";
import { EmptyState, Skeletons } from "@/components/ui";
import { clientsApi, diaryApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

const TIME = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Recusa no próprio app, antes de enviar: mesma regra e mesma mensagem da API. */
export const checkFiles = (files: File[], limits: DiarySettings["limits"]): string | null =>
  checkDiaryLimits(files.map((f) => ({ size: f.size, contentType: f.type })), limits);

type PetOption = { id: string; name: string; tutor: string };

export function DiaryBoard() {
  const toast = useToast();
  const [posts, setPosts] = useState<DiaryPost[] | null>(null);
  const [settings, setSettings] = useState<DiarySettings | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const [toDelete, setToDelete] = useState<DiaryPost | null>(null);
  const [toUntag, setToUntag] = useState<{ post: DiaryPost; pet: { id: string; name: string } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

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

  return (
    <div className="diary">
      <header className="diary-head">
        <div>
          <h2>Fotos e vídeos do dia</h2>
          <p className="muted small">
            Os tutores veem no portal os posts dos pets deles.
            {limits && ` Até ${limits.maxPerPost} mídias por post, foto de até ${formatBytes(limits.maxPhotoBytes)} e vídeo de até ${formatBytes(limits.maxVideoBytes)}.`}
          </p>
        </div>
        <button className="btn" onClick={() => setNewOpen(true)} disabled={settings?.available === false} title={settings?.available === false ? "O envio será liberado pela We Tech" : undefined}>
          <Icon name="plus" size={16} /> Novo post
        </button>
      </header>
      {settings?.available === false && (
        <p className="notice-inline" role="status">O envio de fotos e vídeos ainda não está ligado nesta creche. Fale com a We Tech.</p>
      )}

      {!posts && loadError && (
        <EmptyState icon="camera" title="Não deu para carregar o diário" text={loadError}>
          <button className="btn sm" onClick={() => void load()}>Tentar de novo</button>
        </EmptyState>
      )}
      {!posts && !loadError && <Skeletons count={3} height={160} />}
      {posts && groups.length === 0 && (
        <EmptyState icon="camera" title="Nenhum post ainda" text={settings?.available === false ? "O envio de fotos e vídeos será liberado pela We Tech. Depois disso, os posts dos pets aparecem aqui." : "Suba as fotos e vídeos do dia e marque os pets."}>
          {settings?.available !== false && <button className="btn sm" onClick={() => setNewOpen(true)}>Novo post</button>}
        </EmptyState>
      )}
      {groups.map((g) => (
        <section key={g.day} className="diary-day" aria-label={dayTitle(g.day)}>
          <h3 className="diary-day-title">{dayTitle(g.day)}</h3>
          {g.posts.map((p) => (
            <article key={p.id} className="card panel diary-post">
              <MediaGrid media={p.media} />
              {p.caption && <p className="diary-caption">{p.caption}</p>}
              <ul className="diary-pets" aria-label="Pets marcados">
                {p.pets.map((pet) => (
                  <li key={pet.id} className="chip tag">
                    <span>{pet.name}</span>
                    <button type="button" className="icon-btn" aria-label={`Tirar ${pet.name} do post`} onClick={() => setToUntag({ post: p, pet })}>
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <footer className="diary-foot">
                <small className="muted">
                  {p.origin === "instagram" ? "Veio do Instagram, marcado por " : "Subiu "}
                  {p.author} às {TIME.format(new Date(p.createdAt))}
                </small>
                <button className="btn sm quiet danger-text" onClick={() => setToDelete(p)}>
                  <Icon name="trash" size={16} /> Apagar post
                </button>
              </footer>
            </article>
          ))}
        </section>
      ))}

      {newOpen && limits && (
        <NewPost
          limits={limits}
          clients={clients}
          onClose={() => setNewOpen(false)}
          onDone={async () => {
            setNewOpen(false);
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

function NewPost({
  limits,
  clients,
  onClose,
  onDone,
}: {
  limits: DiarySettings["limits"];
  clients: Client[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [petIds, setPetIds] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const options = useMemo<PetOption[]>(
    () => clients.flatMap((c) => c.pets.map((p) => ({ id: p.id, name: p.name, tutor: c.name }))),
    [clients],
  );
  const shown = options.filter((o) => fold(`${o.name} ${o.tutor}`).includes(fold(q)));
  const problem = files.length > 0 ? checkFiles(files, limits) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const refusal = checkFiles(files, limits);
    if (refusal) return setError(refusal);
    if (petIds.length === 0) return setError("Marque pelo menos um pet.");
    setSaving(true);
    setError("");
    try {
      await diaryApi.create(files, petIds, caption.trim());
      await onDone();
    } catch (err) {
      setError(friendly(err));
      setSaving(false);
    }
  }

  return (
    <Modal open title="Novo post" onClose={onClose} wide>
      <form className="form diary-form" onSubmit={submit}>
        <label className="field">
          <span>Fotos e vídeos</span>
          <input
            className="input"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
            onChange={(e) => {
              setFiles(Array.from(e.target.files ?? []));
              setError("");
            }}
          />
          <small className="muted">Até {limits.maxPerPost} mídias; foto de até {formatBytes(limits.maxPhotoBytes)} e vídeo de até {formatBytes(limits.maxVideoBytes)}.</small>
        </label>
        {files.length > 0 && (
          <ul className="diary-files">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <Icon name={f.type.startsWith("video/") ? "clock" : "camera"} size={16} />
                <span>{f.name}</span>
                <small className="muted">{formatBytes(f.size)}</small>
              </li>
            ))}
          </ul>
        )}
        {problem && <p className="error" role="alert">{problem}</p>}

        <fieldset className="field diary-pick">
          <legend>Pets no post</legend>
          <input className="input" type="search" placeholder="Buscar pet ou tutor" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar pet ou tutor" />
          <ul>
            {shown.map((o) => (
              <li key={o.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={petIds.includes(o.id)}
                    onChange={(e) => setPetIds(e.target.checked ? [...petIds, o.id] : petIds.filter((id) => id !== o.id))}
                  />
                  <span>{o.name}</span>
                  <small className="muted">{o.tutor}</small>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="muted small">Nenhum pet encontrado.</li>}
          </ul>
        </fieldset>

        <label className="field">
          <span>Legenda (opcional)</span>
          <textarea className="input" rows={2} maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </label>

        {error && !problem && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn quiet" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={saving || files.length === 0 || problem !== null}>{saving ? "Enviando..." : "Publicar"}</button>
        </div>
      </form>
    </Modal>
  );
}

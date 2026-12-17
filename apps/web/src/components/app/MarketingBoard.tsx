"use client";

import {
  DEFAULT_MARKETING_CONSENT,
  POST_TYPES_LIST,
  type MarketingList,
  type MarketingPost,
  type MarketingPostCreateInput,
  type PostType,
} from "@petsystem/contracts";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { EmptyState, Skeletons } from "@/components/ui";
import { marketingApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const TYPE_LABEL: Record<PostType, string> = Object.fromEntries(
  POST_TYPES_LIST.map((t) => [t.type, t.name]),
) as Record<PostType, string>;

const STATUS_LABEL: Record<MarketingPost["status"], string> = {
  rascunho: "Rascunho",
  agendado: "Agendado",
  pronto: "Pronto para publicar",
  publicado: "Publicado",
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

/** Baixa a imagem da exportação e copia a legenda para a creche colar no Instagram. */
async function downloadExport(image: Blob, caption: string): Promise<void> {
  const url = URL.createObjectURL(image);
  const a = document.createElement("a");
  a.href = url;
  a.download = "post.png";
  a.click();
  URL.revokeObjectURL(url);
  try {
    await navigator.clipboard.writeText(caption);
  } catch {
    // Sem clipboard (permissão do navegador): a imagem já baixou; a legenda fica no aviso.
  }
}

export function MarketingBoard() {
  const toast = useToast();
  const { can } = useSession();
  const publish = can("publishMarketing"); // dono e gerente: publicar, agendar, marcar como publicado
  const [list, setList] = useState<MarketingList | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MarketingPost | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    marketingApi.list().then(setList, (e) => setError(friendly(e)));
  }, []);
  useEffect(load, [load]);

  async function act(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      toast(done);
      load();
    } catch (e) {
      toast(friendly(e), "error");
    }
  }

  const scheduled = (list?.posts ?? []).filter((p) => p.status === "agendado");

  return (
    <div className="stack-page">
      <div className="toolbar">
        <p className="muted">
          Monte posts com a marca da creche e exporte para postar no Instagram. Nada é publicado
          sozinho: toda publicação passa por você.
        </p>
        <button className="btn" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} /> Novo post
        </button>
      </div>

      {list && list.readyCount > 0 && (
        <p className="badge warn" role="status">
          <Icon name="bell" size={14} /> {list.readyCount} post(s) prontos para publicar — exporte
          e poste no Instagram.
        </p>
      )}

      {scheduled.length > 0 && (
        <section className="card">
          <header>
            <h3>Fila de agendados</h3>
          </header>
          <ul className="members">
            {scheduled.map((p) => (
              <li key={p.id}>
                <Icon name="clock" size={18} />
                <div className="who">
                  <strong>{p.headline}</strong>
                  <small className="muted">
                    {TYPE_LABEL[p.type]} · {p.scheduledAt ? when(p.scheduledAt) : "sem hora"}
                  </small>
                </div>
                <span className="badge ok">Na fila</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!list && !error && <Skeletons count={3} height={72} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {list && list.posts.length === 0 && !creating && (
        <EmptyState
          icon="sparkle"
          title="Nenhum post ainda"
          text="Monte o primeiro post: aviso, criativo ou momento da creche."
        >
          <button className="btn" onClick={() => setCreating(true)}>
            Montar post
          </button>
        </EmptyState>
      )}

      {list && list.posts.length > 0 && (
        <ul className="members">
          {list.posts.map((p) => (
            <li key={p.id}>
              {p.artUrl ? (
                <img className="shop-logo" src={p.artUrl} alt={`Arte: ${p.headline}`} width={48} height={48} />
              ) : (
                <Icon name="sparkle" size={20} />
              )}
              <div className="who">
                <strong>{p.headline}</strong>
                <small className="muted">
                  {TYPE_LABEL[p.type]} · {STATUS_LABEL[p.status]}
                  {p.publishedAt ? ` · publicado em ${when(p.publishedAt)}` : ""}
                </small>
              </div>
              <div className="row-actions">
                <button className="btn sm ghost" onClick={() => setEditing(p)}>
                  <Icon name="edit" size={14} /> Abrir
                </button>
                <button
                  className="btn sm"
                  onClick={() => act(() => marketingApi.exportPost(p.id).then((r) => downloadExport(r.image, r.caption)), "Imagem baixada; legenda copiada.")}
                >
                  <Icon name="download" size={14} /> Exportar
                </button>
                {publish && p.status !== "publicado" && (
                  <button
                    className="btn sm quiet"
                    onClick={() => act(() => marketingApi.markPublished(p.id), "Marcado como publicado.")}
                  >
                    <Icon name="check" size={14} /> Marquei que publiquei
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <CreatePostModal
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            setCreating(false);
            setEditing(p);
          }}
        />
      )}
      {editing && <PostEditor post={editing} publish={publish} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CreatePostModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (post: MarketingPost) => void;
}) {
  const [type, setType] = useState<PostType>("aviso");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body: MarketingPostCreateInput = { type };
      onCreated(await marketingApi.create(body));
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="Novo post" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <p className="muted small">
          O post sai de um modelo pronto, com a marca da creche. Você edita o texto depois.
        </p>
        <div className="swatches" role="radiogroup" aria-label="Tipo do post">
          {POST_TYPES_LIST.map((t) => (
            <button
              key={t.type}
              type="button"
              role="radio"
              aria-checked={type === t.type}
              className={`btn${type === t.type ? "" : " ghost"}`}
              onClick={() => setType(t.type)}
            >
              {t.name}
            </button>
          ))}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="btn quiet" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Montando..." : "Montar post"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Preview, edição, foto, exportação e agendamento (dono/gerente). */
function PostEditor({
  post,
  publish,
  onClose,
}: {
  post: MarketingPost;
  publish: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState({
    headline: post.headline,
    text: post.text,
    caption: post.caption,
    consentNote: post.consentNote || DEFAULT_MARKETING_CONSENT,
  });
  const [previewToken, setPreviewToken] = useState(post.previewToken);
  const [when_, setWhen] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const patch = (next: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...next }));

  async function save(fn: () => Promise<MarketingPost | void>, done: string) {
    try {
      const updated = await fn();
      // Nem toda ação devolve o post (exportar só baixa); quando devolve, o carimbo do preview
      // muda e o agendamento passa a exigir o preview novo.
      if (updated && "previewToken" in updated) setPreviewToken(updated.previewToken);
      toast(done);
    } catch (e) {
      setError(friendly(e));
    }
  }

  async function schedule(e: FormEvent) {
    e.preventDefault();
    if (!when_) {
      setError("Escolha a hora da publicação.");
      return;
    }
    await save(
      () => marketingApi.schedule(post.id, previewToken, new Date(when_).toISOString()),
      "Agendado: no horário o post aparece na central para exportar.",
    );
  }

  return (
    <Modal open wide title={`Post: ${post.headline}`} onClose={onClose}>
      <div className="stack">
        {post.artUrl && (
          <img className="brand-image-box" src={post.artUrl} alt={`Prévia: ${post.headline}`} />
        )}
        <p className="muted small" role="note">
          <Icon name="alert" size={14} /> {draft.consentNote || DEFAULT_MARKETING_CONSENT}
        </p>

        <label className="field">
          <span>Título da arte</span>
          <input
            className="input"
            maxLength={60}
            value={draft.headline}
            onChange={(e) => patch({ headline: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Linha de apoio</span>
          <input
            className="input"
            maxLength={300}
            value={draft.text}
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Legenda do Instagram</span>
          <textarea
            className="input"
            maxLength={2200}
            rows={5}
            value={draft.caption}
            onChange={(e) => patch({ caption: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Lembrete de consentimento (editável)</span>
          <input
            className="input"
            maxLength={300}
            value={draft.consentNote}
            onChange={(e) => patch({ consentNote: e.target.value })}
          />
        </label>

        <div className="row-actions">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            aria-label="Escolher foto do post"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                void save(() => marketingApi.photo(post.id, file), "Foto adicionada ao post.");
            }}
          />
          <button className="btn sm ghost" onClick={() => fileRef.current?.click()}>
            <Icon name="plus" size={14} /> Foto (opcional)
          </button>
          {post.photoUrl && (
            <button
              className="btn sm quiet"
              onClick={() => void save(() => marketingApi.removePhoto(post.id), "Foto removida.")}
            >
              <Icon name="trash" size={14} /> Tirar foto
            </button>
          )}
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="form-actions">
          <button
            className="btn"
            onClick={() =>
              void save(
                () =>
                  marketingApi
                    .update(post.id, draft)
                    .then((p) => marketingApi.render(p.id)),
                "Preview atualizado com a marca da creche.",
              )
            }
          >
            <Icon name="sparkle" size={14} /> Atualizar preview
          </button>
          <button
            className="btn"
            onClick={() =>
              void save(
                () =>
                  marketingApi
                    .update(post.id, draft)
                    .then((p) => marketingApi.exportPost(p.id).then((r) => downloadExport(r.image, r.caption))),
                "Imagem baixada; legenda copiada.",
              )
            }
          >
            <Icon name="download" size={14} /> Exportar
          </button>
        </div>

        {publish && (
          <form onSubmit={schedule} className="stack">
            <h4>Agendar</h4>
            <p className="muted small">
              Agendar é confirmar o preview com hora. No horário, o post vira &quot;pronto para
              publicar&quot; e aparece na central de notificações.
            </p>
            <label className="field">
              <span>Quando publicar</span>
              <input
                className="input"
                type="datetime-local"
                value={when_}
                onChange={(e) => setWhen(e.target.value)}
              />
            </label>
            <div className="form-actions">
              <button type="submit" className="btn">
                <Icon name="clock" size={14} /> Agendar
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
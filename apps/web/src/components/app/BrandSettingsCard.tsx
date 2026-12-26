"use client";

import type { BrandImageKind, Shop } from "@petsystem/contracts";
import { BRAND_PRESETS, brandTones, contrastWithDark, contrastWithWhite, isReadableBrandColor, isReadableOnBar, MIN_BRAND_CONTRAST } from "@petsystem/contracts";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Icon } from "@/components/Icon";
import { brandApi } from "@/lib/api";
import { checkBrandFile, hexToHsv, hsvToHex, wheelPoint, type Hsv } from "@/lib/brand";
import { friendly } from "@/lib/messages";
import { onPrimary, resolveBrand } from "@/lib/theme";
import { useToast } from "@/lib/toast";

const IMAGES: { kind: BrandImageKind; field: "logoUrl" | "coverUrl"; label: string; hint: string }[] = [
  { kind: "logo", field: "logoUrl", label: "Logo", hint: "Aparece no menu do app e no topo do portal. Fica com até 512px." },
  { kind: "capa", field: "coverUrl", label: "Foto de capa", hint: "Aparece no topo do portal do tutor. Fica com até 1600px." },
];

const TONES = [
  { key: "deep", label: "Escuro" },
  { key: "ink", label: "Texto" },
  { key: "soft", label: "Claro" },
  { key: "mist", label: "Fundo" },
] as const;

/** Marca da loja: logo, capa e cor principal. Só aparece para quem tem editBrand (o dono). */
export function BrandSettingsCard({
  shop,
  canEdit,
  onSaved,
  open = true,
  onToggle,
}: {
  shop: Shop;
  canEdit: boolean;
  onSaved: () => Promise<void> | void;
  /** PET-94: grupo do acordeão de configurações; sem onToggle o cartão abre sempre. */
  open?: boolean;
  onToggle?: () => void;
}) {
  return (
    <section className="card panel rise brand-card" id="marca">
      <header>
        {onToggle ? (
          <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
            <span className="acc-title">
              <h3>Marca</h3>
              <p className="muted small">Logo, foto de capa e cor da sua loja no app da equipe e no portal do tutor.</p>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        ) : (
          <div>
            <h3>Marca</h3>
            <p className="muted small">Logo, foto de capa e cor da sua loja no app da equipe e no portal do tutor.</p>
          </div>
        )}
      </header>
      {open && (
        <>
          {!canEdit && <p className="muted small">Na demonstração a marca fica travada, para todo mundo ver a mesma loja.</p>}
          <div className="brand-images">
            {IMAGES.map((img) => (
              <ImageSlot key={img.kind} {...img} url={shop[img.field]} canEdit={canEdit} onSaved={onSaved} />
            ))}
          </div>
          <ColorPicker shop={shop} canEdit={canEdit} onSaved={onSaved} />
        </>
      )}
    </section>
  );
}

function ImageSlot({ kind, label, hint, url, canEdit, onSaved }: { kind: BrandImageKind; label: string; hint: string; url: string | null; canEdit: boolean; onSaved: () => Promise<void> | void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function choose(chosen: File | undefined) {
    if (!chosen) return;
    const problem = checkBrandFile(chosen);
    setError(problem ?? "");
    if (problem) return;
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
  }

  function cancel() {
    setFile(null);
    setPreview(null);
    if (input.current) input.current.value = "";
  }

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      cancel();
      await onSaved();
      toast(done);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const shown = preview ?? url;
  return (
    <div className={`brand-image ${kind}`}>
      <span className="brand-image-label">{label}</span>
      <div className="brand-image-box">
        {shown ? <img src={shown} alt={`Prévia: ${label.toLowerCase()}`} /> : <span className="muted small">Sem {label.toLowerCase()}: vale o padrão do Pet System.</span>}
      </div>
      <small className="muted">{hint} JPG, PNG ou WebP, até 30 MB.</small>
      {canEdit && (
        <div className="row-actions">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={`Escolher ${label.toLowerCase()}`} onChange={(e) => choose(e.target.files?.[0])} />
          {file ? (
            <>
              <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => brandApi.upload(kind, file), `${label} salvo.`)}>{busy ? "Enviando..." : "Salvar"}</button>
              <button type="button" className="btn sm quiet" disabled={busy} onClick={cancel}>Cancelar</button>
            </>
          ) : (
            <>
              <button type="button" className="btn sm ghost" disabled={busy} onClick={() => input.current?.click()}><Icon name="plus" size={16} /> {url ? "Trocar" : "Enviar"}</button>
              {url && <button type="button" className="btn sm quiet" disabled={busy} onClick={() => run(() => brandApi.remove(kind), `${label} removido.`)}><Icon name="trash" size={16} /> Remover</button>}
            </>
          )}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

type Role = "barra" | "acao" | "destaque";
type Explicit = { acao: string | null; barra: string | null; destaque: string | null };

const ROLES: { key: Role; label: string; hint: string }[] = [
  { key: "barra", label: "Barra", hint: "menu lateral e topo do portal" },
  { key: "acao", label: "Ação", hint: "botões e links principais" },
  { key: "destaque", label: "Destaque", hint: "detalhes e marcações" },
];

const hexOk = (v: string) => /^#[0-9a-f]{6}$/.test(v);
const comma = (n: number) => n.toFixed(1).replace(".", ",");

/** Cada cor aceita o texto por cima com contraste mínimo: a ação leva texto branco; barra e destaque, branco ou escuro. */
const readableFor = (role: Role, hex: string) => (role === "acao" ? isReadableBrandColor(hex) : isReadableOnBar(hex));

/**
 * Três cores da marca (barra, ação, destaque) com prévia antes de salvar. Cor sem escolha nasce da
 * ação (ou do padrão do Pet System). Cor sem contraste não deixa salvar e mostra o aviso.
 */
function ColorPicker({ shop, canEdit, onSaved }: { shop: Shop; canEdit: boolean; onSaved: () => Promise<void> | void }) {
  const toast = useToast();
  const saved: Explicit = { acao: shop.brandColor, barra: shop.brandBarColor, destaque: shop.brandAccentColor };
  const [explicit, setExplicit] = useState<Explicit>(saved);
  const [role, setRole] = useState<Role>("acao");
  const resolved = resolveBrand({ brandColor: explicit.acao, brandBarColor: explicit.barra, brandAccentColor: explicit.destaque });
  const color = resolved[role];
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(color));
  const [typed, setTyped] = useState(color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sync = (hex: string) => {
    setTyped(hex);
    setHsv(hexToHsv(hex));
  };
  const set = (key: Role, hex: string | null) => setExplicit((e) => ({ ...e, [key]: hex }));
  const pick = (hex: string) => {
    set(role, hex);
    sync(hex);
  };
  const fromWheel = (next: Hsv) => {
    const hex = hsvToHex(next);
    setHsv(next);
    setTyped(hex);
    set(role, hex);
  };
  const choose = (next: Role) => {
    setRole(next);
    sync(resolved[next]);
  };

  const problems = ROLES.filter((r) => !readableFor(r.key, resolved[r.key]));
  const changed = (["acao", "barra", "destaque"] as const).some((k) => explicit[k] !== saved[k]);
  const custom = (["acao", "barra", "destaque"] as const).some((k) => saved[k] !== null);
  const tones = brandTones(resolved.acao);
  const on = { barra: onPrimary(resolved.barra), acao: onPrimary(resolved.acao), destaque: onPrimary(resolved.destaque) };

  async function save(next: Explicit, done: string) {
    setBusy(true);
    setError("");
    try {
      await brandApi.color({ brandColor: next.acao, brandBarColor: next.barra, brandAccentColor: next.destaque });
      await onSaved();
      setExplicit(next);
      if (next.acao === null && next.barra === null && next.destaque === null) sync(resolveBrand()[role]);
      toast(done);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="brand-color">
      <h4>Cores da marca</h4>
      <div className="role-tabs" role="group" aria-label="Qual cor editar">
        {ROLES.map((r) => (
          <button key={r.key} type="button" className="role-tab" aria-pressed={role === r.key} onClick={() => choose(r.key)}>
            <span className="role-dot" style={{ background: resolved[r.key] }} aria-hidden="true" />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      <p className="muted small">{ROLES.find((r) => r.key === role)!.label}: {ROLES.find((r) => r.key === role)!.hint}.</p>
      {role === "acao" && (explicit.barra === null || explicit.destaque === null) && (
        <p className="muted small" data-testid="marca-segue-acao">
          {explicit.barra === null && explicit.destaque === null ? "Barra e Destaque" : explicit.barra === null ? "A Barra" : "O Destaque"} seguem a Ação até você escolher outra cor para {explicit.barra === null && explicit.destaque === null ? "elas" : explicit.barra === null ? "ela" : "ele"}.
        </p>
      )}

      <div className="swatches" role="radiogroup" aria-label="Cores prontas">
        {BRAND_PRESETS.map((p) => (
          <button key={p.color} type="button" role="radio" aria-checked={color === p.color} aria-label={p.name} title={p.name} disabled={!canEdit} className="swatch" style={{ background: p.color }} onClick={() => pick(p.color)} />
        ))}
      </div>

      <div className="brand-custom">
        <ColorWheel value={hsv} disabled={!canEdit} onChange={fromWheel} />
        <div className="brand-custom-fields">
          <label className="field"><span>Brilho</span>
            <input type="range" min={0} max={100} disabled={!canEdit} value={Math.round(hsv.v * 100)} onChange={(e) => fromWheel({ ...hsv, v: Number(e.target.value) / 100 })} />
          </label>
          <label className="field"><span>Código da cor</span>
            <input className="input" maxLength={7} disabled={!canEdit} value={typed} onChange={(e) => {
              const v = e.target.value.trim().toLowerCase();
              setTyped(v);
              if (/^#[0-9a-f]{6}$/.test(v)) pick(v);
            }} aria-invalid={!hexOk(typed)} />
            {!hexOk(typed) && <small className="error" role="alert">Código de cor inválido. Use # e 6 letras ou números de 0 a 9 e a a f, por exemplo #0b6577.</small>}
          </label>
        </div>
      </div>

      <div className="brand-preview" aria-label="Prévia das cores" data-testid="previa-marca">
        <div className="bp-bar" data-testid="previa-barra" style={{ background: resolved.barra, color: on.barra }}>
          {shop.logoUrl ? <img src={shop.logoUrl} alt="" className="bp-logo" /> : <span className="bp-logo bp-mark" aria-hidden="true"><Icon name="paw" size={16} /></span>}
          <strong>{shop.name}</strong>
        </div>
        <div className="bp-body">
          <button type="button" tabIndex={-1} className="bp-btn" data-testid="previa-acao" style={{ background: resolved.acao, color: on.acao }}>Agendar</button>
          <span className="bp-chip" data-testid="previa-destaque" style={{ background: resolved.destaque, color: on.destaque }}>Destaque</span>
          <span className="bp-state ok">Confirmado</span>
          <span className="bp-state sun">Atenção</span>
          <span className="bp-state danger">Erro</span>
        </div>
        <small className="muted">Estados (sucesso, atenção, erro) e as cores de creche, hotel e banho não mudam.</small>
      </div>

      <div className="tone-preview" aria-label="Prévia dos tons">
        <div className="tone main" style={{ background: tones.brand }}><span>Ação</span><code>{tones.brand}</code></div>
        {TONES.map((t) => (
          <div key={t.key} className={`tone ${t.key}`} style={{ background: tones[t.key] }} data-testid={`tom-${t.key}`}>
            <span>{t.label}</span><code>{tones[t.key]}</code>
          </div>
        ))}
      </div>

      {problems.length === 0 ? (
        <p className="muted small">
          Contraste do texto: barra {comma(Math.max(contrastWithWhite(resolved.barra), contrastWithDark(resolved.barra)))}:1, ação {comma(contrastWithWhite(resolved.acao))}:1, destaque {comma(Math.max(contrastWithWhite(resolved.destaque), contrastWithDark(resolved.destaque)))}:1.
        </p>
      ) : (
        problems.map((r) => (
          <p key={r.key} className="error" role="alert">
            A cor de {r.label.toLowerCase()} é clara demais para ter texto legível (mínimo {comma(MIN_BRAND_CONTRAST)}:1). Escolha um tom mais escuro.
          </p>
        ))
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {canEdit && (
        <div className="form-actions">
          {custom && <button type="button" className="btn quiet" disabled={busy} onClick={() => save({ acao: null, barra: null, destaque: null }, "Cores padrão do Pet System de volta.")}>Voltar ao padrão</button>}
          <button type="button" className="btn" disabled={busy || problems.length > 0 || !changed} onClick={() => save(explicit, "Cores salvas.")}>{busy ? "Salvando..." : "Salvar cores"}</button>
        </div>
      )}
    </div>
  );
}

/** Círculo de cores: o ângulo escolhe a cor e a distância do centro, a intensidade. */
export function ColorWheel({ value, disabled, onChange }: { value: Hsv; disabled?: boolean; onChange: (hsv: Hsv) => void }) {
  const ref = useRef<HTMLDivElement>(null);

  function at(e: PointerEvent<HTMLDivElement>) {
    const box = ref.current?.getBoundingClientRect();
    if (!box || !box.width) return;
    const r = box.width / 2;
    onChange({ ...value, ...wheelPoint((e.clientX - box.left - r) / r, (e.clientY - box.top - r) / r) });
  }

  function key(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 15 : 5;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowRight: { h: (value.h + step) % 360 },
      ArrowLeft: { h: (value.h - step + 360) % 360 },
      ArrowUp: { s: Math.min(1, value.s + step / 100) },
      ArrowDown: { s: Math.max(0, value.s - step / 100) },
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    onChange({ ...value, ...moves[e.key] });
  }

  const rad = ((value.h - 90) * Math.PI) / 180;
  return (
    <div
      ref={ref}
      className="color-wheel"
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Seletor de cor em círculo"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(value.h)}
      aria-valuetext={hsvToHex(value)}
      aria-disabled={disabled}
      onKeyDown={disabled ? undefined : key}
      onPointerDown={disabled ? undefined : (e) => (e.currentTarget.setPointerCapture?.(e.pointerId), at(e))}
      onPointerMove={disabled ? undefined : (e) => e.buttons === 1 && at(e)}
    >
      <span className="wheel-dim" style={{ opacity: 1 - value.v }} />
      <span className="wheel-dot" style={{ left: `${50 + Math.cos(rad) * value.s * 50}%`, top: `${50 + Math.sin(rad) * value.s * 50}%`, background: hsvToHex(value) }} />
    </div>
  );
}

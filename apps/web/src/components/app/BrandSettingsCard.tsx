"use client";

import type { BrandImageKind, Shop } from "@petsystem/contracts";
import { BRAND_PRESETS, brandTones, contrastWithWhite, DEFAULT_BRAND_COLOR, isReadableBrandColor, MIN_BRAND_CONTRAST } from "@petsystem/contracts";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Icon } from "@/components/Icon";
import { brandApi } from "@/lib/api";
import { checkBrandFile, hexToHsv, hsvToHex, wheelPoint, type Hsv } from "@/lib/brand";
import { friendly } from "@/lib/messages";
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
          <ColorPicker current={shop.brandColor} canEdit={canEdit} onSaved={onSaved} />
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

function ColorPicker({ current, canEdit, onSaved }: { current: string | null; canEdit: boolean; onSaved: () => Promise<void> | void }) {
  const toast = useToast();
  const [color, setColor] = useState(current ?? DEFAULT_BRAND_COLOR);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(current ?? DEFAULT_BRAND_COLOR));
  const [typed, setTyped] = useState(color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = (hex: string) => {
    setColor(hex);
    setTyped(hex);
    setHsv(hexToHsv(hex));
  };
  const fromWheel = (next: Hsv) => {
    const hex = hsvToHex(next);
    setHsv(next);
    setColor(hex);
    setTyped(hex);
  };

  const readable = isReadableBrandColor(color);
  const tones = brandTones(color);
  const changed = color !== (current ?? DEFAULT_BRAND_COLOR);

  async function save(next: string | null, done: string) {
    setBusy(true);
    setError("");
    try {
      await brandApi.color(next);
      await onSaved();
      if (next === null) pick(DEFAULT_BRAND_COLOR);
      toast(done);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="brand-color">
      <h4>Cor principal</h4>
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
            }} />
          </label>
        </div>
      </div>

      <div className="tone-preview" aria-label="Prévia dos tons">
        <div className="tone main" style={{ background: tones.brand }}><span>Principal</span><code>{tones.brand}</code></div>
        {TONES.map((t) => (
          <div key={t.key} className={`tone ${t.key}`} style={{ background: tones[t.key] }} data-testid={`tom-${t.key}`}>
            <span>{t.label}</span><code>{tones[t.key]}</code>
          </div>
        ))}
      </div>
      {readable ? (
        <p className="muted small">Contraste com texto branco: {contrastWithWhite(color).toFixed(1).replace(".", ",")}:1.</p>
      ) : (
        <p className="error" role="alert">Essa cor é clara demais para texto branco (mínimo {String(MIN_BRAND_CONTRAST).replace(".", ",")}:1). Escolha um tom mais escuro.</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {canEdit && (
        <div className="form-actions">
          {current && <button type="button" className="btn quiet" disabled={busy} onClick={() => save(null, "Cor padrão do Pet System de volta.")}>Voltar ao padrão</button>}
          <button type="button" className="btn" disabled={busy || !readable || !changed} onClick={() => save(color, "Cor salva.")}>{busy ? "Salvando..." : "Salvar cor"}</button>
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

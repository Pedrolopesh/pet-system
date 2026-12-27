import type { CSSProperties, ReactNode } from "react";
import { initials } from "@/lib/format";
import { Icon, type IconName } from "./Icon";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "brand",
  index = 0,
  lead = false,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: IconName;
  tone?: "brand" | "sun" | "ok" | "info";
  index?: number;
  /** KPI de destaque do painel da creche (PET-55): maior número e mais largo que os outros. */
  lead?: boolean;
}) {
  return (
    <article className={`stat card rise${tone === "brand" ? "" : ` ${tone}`}${lead ? " lead" : ""}`} style={{ "--i": index } as CSSProperties}>
      <span className="stat-ic">
        <Icon name={icon} size={20} />
      </span>
      <p className="stat-label">{label}</p>
      <p className="stat-value num">{value}</p>
      {hint && <p className="stat-hint">{hint}</p>}
    </article>
  );
}

export function EmptyState({ icon = "paw", title, text, children, iconSize = 26 }: { icon?: IconName; title: string; text?: string; children?: ReactNode; iconSize?: number }) {
  return (
    <div className="empty">
      <span className="empty-ic">
        <Icon name={icon} size={iconSize} />
      </span>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

const TONES = ["#0b6570", "#2563eb", "#0d9488", "#d97706", "#db2777", "#43378c", "#15803d"];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const tone = TONES[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % TONES.length];
  return (
    <span className="avatar" style={{ background: tone, width: size, height: size, fontSize: Math.max(14, size * 0.38) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Skeletons({ count, height }: { count: number; height: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </>
  );
}

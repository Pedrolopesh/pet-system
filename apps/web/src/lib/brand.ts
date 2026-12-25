"use client";

import { BRAND_IMAGE_TYPES, BRAND_MAX_UPLOAD_BYTES, brandTones } from "@petsystem/contracts";
import { useEffect } from "react";
import { type BrandColors, normalizeColors, onPrimary, THEME_VARS, themeVars } from "@/lib/theme";

/** Variáveis de CSS da marca (as de styles/base.css e as do menu lateral em app.css). */
export const BRAND_VARS = [
  "--brand",
  "--brand-deep",
  "--brand-ink",
  "--brand-soft",
  "--brand-mist",
  "--side-top",
  "--side-bottom",
  "--side-glow",
  "--barra",
  "--acao",
  "--destaque",
  "--on-barra",
  "--on-acao",
  "--on-destaque",
] as const;

/** Cor principal e os 4 tons como variáveis de CSS. Sem cor, nada muda (vale o Design A do base.css). */
export function brandVars(colors: string | null | undefined | BrandColors): Partial<Record<(typeof BRAND_VARS)[number], string>> | null {
  const { brandColor: color, brandBarColor, brandAccentColor } = normalizeColors(colors);
  if (!color && !brandBarColor && !brandAccentColor) return null;
  if (!color) {
    // Só barra e/ou destaque: troca só essas, o resto fica no padrão.
    const vars: Partial<Record<(typeof BRAND_VARS)[number], string>> = {};
    if (brandBarColor) {
      const barra = brandBarColor.toLowerCase();
      Object.assign(vars, { "--barra": barra, "--on-barra": onPrimary(barra), "--side-top": barra, "--side-bottom": barra });
    }
    if (brandAccentColor) {
      const destaque = brandAccentColor.toLowerCase();
      Object.assign(vars, { "--destaque": destaque, "--on-destaque": onPrimary(destaque) });
    }
    return vars;
  }
  const t = brandTones(color);
  const barra = (brandBarColor ?? t.brand).toLowerCase();
  const destaque = (brandAccentColor ?? t.brand).toLowerCase();
  return {
    "--brand": t.brand,
    "--brand-deep": t.deep,
    "--brand-ink": t.ink,
    "--brand-soft": t.soft,
    "--brand-mist": t.mist,
    "--side-top": t.ink,
    "--side-bottom": `color-mix(in srgb, ${t.ink}, #000 33%)`,
    "--side-glow": `${t.brand}73`,
    "--barra": barra,
    "--acao": t.brand,
    "--destaque": destaque,
    "--on-barra": onPrimary(barra),
    "--on-acao": onPrimary(t.brand),
    "--on-destaque": onPrimary(destaque),
  };
}

/**
 * Aplica a marca da loja na página inteira (inclusive modais e avisos) e desfaz ao sair.
 * Loja com creche veste o tema da CTD (a cor própria da loja, se houver, troca só a cor principal);
 * as demais só mudam se tiverem cor própria.
 */
export function useBrandTheme(colors: string | null | undefined | BrandColors, businessTypes?: readonly string[]): void {
  const key = businessTypes?.join(",") ?? "";
  const { brandColor, brandBarColor, brandAccentColor } = normalizeColors(colors);
  useEffect(() => {
    const c = { brandColor, brandBarColor, brandAccentColor };
    const vars = themeVars(key.split(","), c) ?? brandVars(c);
    if (!vars) return;
    const root = document.documentElement.style;
    for (const [name, value] of Object.entries(vars)) root.setProperty(name, value);
    return () => {
      for (const name of [...BRAND_VARS, ...THEME_VARS]) root.removeProperty(name);
    };
  }, [brandColor, brandBarColor, brandAccentColor, key]);
}

/** Confere o arquivo antes de enviar, com as mesmas regras da API (que confere de novo). */
export function checkBrandFile(file: File): string | null {
  if (!(BRAND_IMAGE_TYPES as readonly string[]).includes(file.type)) return "Use uma imagem JPG, PNG ou WebP.";
  if (file.size > BRAND_MAX_UPLOAD_BYTES) return "A imagem pode ter no máximo 30 MB.";
  return null;
}

/* Seletor em círculo: matiz pelo ângulo, saturação pela distância do centro, brilho na barra. */

export type Hsv = { h: number; s: number; v: number };

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

/** Ponto clicado no círculo (relativo ao centro, raio 1) para matiz e saturação. */
export function wheelPoint(x: number, y: number): { h: number; s: number } {
  const h = ((Math.atan2(y, x) * 180) / Math.PI + 450) % 360; // 0° no topo, sentido horário
  return { h, s: Math.min(1, Math.hypot(x, y)) };
}

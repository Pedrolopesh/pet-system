import { brandTones } from "@petsystem/contracts";

/**
 * Tema das lojas com creche. Cores e logo ficam em tokens (variáveis de CSS); as telas só leem os
 * tokens. Outra marca troca os valores abaixo (ou a cor da loja) sem mexer em nenhuma tela.
 */
export type ThemeTokens = {
  name: string;
  subtitle: string;
  /** Caminho do logo. Se o arquivo não carregar, o menu mostra as iniciais do nome. */
  logo: string;
  primary: string;
  /** Preto da faixa do menu e do cabeçalho do portal. */
  dark: string;
  darkSoft: string;
  /** Texto dourado claro sobre o preto. */
  darkInk: string;
  bg: string;
  surface: string;
  line: string;
  ink: string;
  muted: string;
};

export const CTD_THEME: ThemeTokens = {
  name: "CTD",
  subtitle: "Centro de Treinamento Canino",
  logo: "/img/ctd-logo.png",
  primary: "#c9a227",
  dark: "#111111",
  darkSoft: "#2a2a2a",
  darkInk: "#f3e3ae",
  bg: "#f7f6f2",
  surface: "#ffffff",
  line: "#e4e2dc",
  ink: "#1d2129",
  muted: "#646b78",
};

export const DARK_TEXT = "#111111";
export const LIGHT_TEXT = "#ffffff";
export const MIN_BUTTON_CONTRAST = 4.5;

const channel = (v: number): number => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Luminância relativa (WCAG) de uma cor #RRGGBB. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** Contraste entre duas cores, de 1 a 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Texto do botão principal: o de maior contraste com a cor do tema, para qualquer marca. */
export function onPrimary(color: string): string {
  return contrast(color, LIGHT_TEXT) >= contrast(color, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

export const hasCreche = (types: readonly string[] | undefined): boolean => !!types?.includes("creche");

/** Layout das telas do painel: o novo só para loja com creche; pet shop e clínica ficam como sempre. */
export type Layout = "creche" | "padrao";
export const layoutFor = (types: readonly string[] | undefined): Layout => (hasCreche(types) ? "creche" : "padrao");

export const THEME_VARS = [
  "--brand",
  "--brand-deep",
  "--brand-ink",
  "--brand-soft",
  "--brand-mist",
  "--on-brand",
  "--side-top",
  "--side-bottom",
  "--side-glow",
  "--bg",
  "--surface",
  "--line",
  "--line-strong",
  "--ink",
  "--muted",
  "--soft",
  "--portal-glow",
  "--theme-dark",
  "--theme-dark-soft",
  "--theme-dark-ink",
] as const;
export type ThemeVar = (typeof THEME_VARS)[number];

/**
 * Variáveis de CSS do tema. Loja sem creche: null (vale o roxo do base.css). Loja com creche: a CTD,
 * e, se a loja tiver cor própria, ela troca só a cor principal e os tons dela.
 */
export function themeVars(
  businessTypes: readonly string[] | undefined,
  brandColor?: string | null,
  tokens: ThemeTokens = CTD_THEME,
): Record<ThemeVar, string> | null {
  if (!hasCreche(businessTypes)) return null;
  const primary = brandColor ? brandColor.toLowerCase() : tokens.primary;
  const t = brandTones(primary);
  return {
    "--brand": t.brand,
    "--brand-deep": t.deep,
    "--brand-ink": t.ink,
    "--brand-soft": t.soft,
    "--brand-mist": t.mist,
    "--on-brand": onPrimary(primary),
    "--side-top": tokens.dark,
    "--side-bottom": tokens.dark,
    "--side-glow": "transparent",
    "--bg": tokens.bg,
    "--surface": tokens.surface,
    "--line": tokens.line,
    "--line-strong": tokens.line,
    "--ink": tokens.ink,
    "--muted": tokens.muted,
    "--soft": tokens.muted,
    "--portal-glow": "transparent",
    "--theme-dark": tokens.dark,
    "--theme-dark-soft": tokens.darkSoft,
    "--theme-dark-ink": tokens.darkInk,
  };
}

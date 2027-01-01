import { temDaycare } from "@petsystem/contracts";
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
  name: "Pet System",
  subtitle: "Centro de Treinamento Canino",
  logo: "/img/ctd-logo.png",
  primary: "#0b6570",
  dark: "#17313b",
  darkSoft: "#24424e",
  darkInk: "#ffffff",
  bg: "#e6ecee",
  surface: "#ffffff",
  line: "#c3d0d4",
  ink: "#17313b",
  muted: "#4a626b",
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

/** As três cores da marca da loja: ação (a principal), barra e destaque. Vazio = padrão ou a ação. */
export type BrandColors = {
  brandColor?: string | null;
  brandBarColor?: string | null;
  brandAccentColor?: string | null;
};

export const normalizeColors = (c?: string | null | BrandColors): BrandColors =>
  typeof c === "string" ? { brandColor: c } : (c ?? {});

export const DEFAULT_ACCENT = "#c9a227";

/**
 * Cores que valem de fato: a que a loja escolheu ou, sem escolha, a de ação (que nasce da cor
 * principal já salva) ou o padrão do tema. Quem só tinha a cor principal fica como antes.
 */
export function resolveBrand(
  colors?: string | null | BrandColors,
  tokens: ThemeTokens = CTD_THEME,
): { barra: string; acao: string; destaque: string } {
  const { brandColor, brandBarColor, brandAccentColor } = normalizeColors(colors);
  return {
    barra: (brandBarColor ?? brandColor)?.toLowerCase() ?? tokens.dark,
    acao: brandColor?.toLowerCase() ?? tokens.primary,
    destaque: (brandAccentColor ?? brandColor)?.toLowerCase() ?? DEFAULT_ACCENT,
  };
}

/** Visual de creche: quem tem creche ou hotel. Para saber se presta um serviço, use `servicosDaLoja`. */
export const hasCreche = (types: readonly string[] | undefined): boolean => temDaycare(types);

/** PET-143: "creche" nos rótulos só quando a creche é o único tipo da loja; com mais de um tipo, "loja". */
export const soCreche = (types: readonly string[] | undefined): boolean => hasCreche(types) && types!.every((t) => t === "creche" || t === "hotel");

/** Como a interface chama o negócio: quem tem creche nunca vê "loja". */
export const nomeLugar = (types: readonly string[] | undefined): string => (hasCreche(types) ? "creche" : "loja");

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
  "--barra",
  "--acao",
  "--destaque",
  "--on-barra",
  "--on-acao",
  "--on-destaque",
  "--svc-creche",
  "--svc-creche-soft",
  "--svc-hotel",
  "--svc-hotel-soft",
  "--svc-banho",
  "--svc-banho-soft",
  "--ok",
  "--ok-soft",
  "--danger",
  "--danger-soft",
  "--sun",
  "--sun-soft",
] as const;
export type ThemeVar = (typeof THEME_VARS)[number];

/**
 * Variáveis de CSS do tema (Design A). Loja sem creche: null (vale o base.css).
 * Loja com creche: os fixos do desenho valem sempre; a cor própria da loja troca só
 * barra, ação e destaque (logo e guia da casa). Estado e serviço nunca mudam.
 */
export function themeVars(
  businessTypes: readonly string[] | undefined,
  colors?: string | null | BrandColors,
  tokens: ThemeTokens = CTD_THEME,
): Record<ThemeVar, string> | null {
  if (!hasCreche(businessTypes)) return null;
  const { barra, acao: primary, destaque } = resolveBrand(colors, tokens);
  const t = brandTones(primary);
  return {
    "--brand": t.brand,
    "--brand-deep": t.deep,
    "--brand-ink": t.ink,
    "--brand-soft": t.soft,
    "--brand-mist": t.mist,
    "--on-brand": onPrimary(primary),
    "--side-top": barra,
    "--side-bottom": barra,
    "--side-glow": "transparent",
    "--bg": tokens.bg,
    "--surface": tokens.surface,
    "--line": tokens.line,
    "--line-strong": "#748a93",
    "--ink": tokens.ink,
    "--muted": tokens.muted,
    "--soft": tokens.muted,
    "--portal-glow": "transparent",
    "--theme-dark": barra,
    "--theme-dark-soft": tokens.darkSoft,
    "--theme-dark-ink": tokens.darkInk,
    "--barra": barra,
    "--acao": primary,
    "--destaque": destaque,
    "--on-barra": onPrimary(barra),
    "--on-acao": onPrimary(primary),
    "--on-destaque": onPrimary(destaque),
    "--svc-creche": "#a03a7a",
    "--svc-creche-soft": "#f5e4ee",
    "--svc-hotel": "#43378c",
    "--svc-hotel-soft": "#e4e2f3",
    "--svc-banho": "#1c66b2",
    "--svc-banho-soft": "#dfebf7",
    "--ok": "#23633e",
    "--ok-soft": "#dcebdf",
    "--danger": "#b3261e",
    "--danger-soft": "#f9e1de",
    "--sun": "#8a4f00",
    "--sun-soft": "#f8e8cf",
  };
}

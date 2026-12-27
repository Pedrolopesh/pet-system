"use client";

import { useSyncExternalStore } from "react";

/**
 * Convite para instalar o Pet System como aplicativo (PET-144). O evento do Chrome
 * (beforeinstallprompt) pode chegar antes de a tela montar, por isso ele é guardado aqui, num
 * lugar só, e a folha de instalação lê daqui.
 */
export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Depois de fechar o aviso, ele não volta por este tempo. */
export const DISMISS_DAYS = 14;
const DISMISS_KEY = "ps.install.dismissedAt";
/** Última área aberta no aparelho: o ícone do app abre nela (equipe no painel, tutor no portal). */
export const AREA_KEY = "ps.area";
export type Area = "app" | "portal";

export type Plataforma = "ios" | "android" | "outra";

export function plataforma(ua: string, touchMac = false): Plataforma {
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && touchMac)) return "ios";
  if (/android/i.test(ua)) return "android";
  return "outra";
}

export function dispensado(now: number, raw: string | null): boolean {
  const at = Number(raw);
  return Number.isFinite(at) && at > 0 && now - at < DISMISS_DAYS * 86_400_000;
}

type Snapshot = { event: InstallPromptEvent | null; installed: boolean };
let snap: Snapshot = { event: null, installed: false };
const listeners = new Set<() => void>();
const set = (next: Snapshot) => {
  snap = next;
  listeners.forEach((l) => l());
};

/** Aberto pelo ícone (sem a barra do navegador). */
export function instalado(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    set({ ...snap, event: e as InstallPromptEvent });
  });
  window.addEventListener("appinstalled", () => set({ event: null, installed: true }));
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useInstallState(): Snapshot {
  return useSyncExternalStore(subscribe, () => snap, () => snap);
}

/** Abre a janela nativa de instalação (Android/Chrome). Devolve se a pessoa aceitou. */
export async function abrirInstalacao(): Promise<boolean> {
  const e = snap.event;
  if (!e) return false;
  set({ ...snap, event: null });
  try {
    await e.prompt();
    const choice = await e.userChoice;
    return choice?.outcome !== "dismissed";
  } catch {
    return false;
  }
}

export function lerDispensa(): boolean {
  try {
    return dispensado(Date.now(), localStorage.getItem(DISMISS_KEY));
  } catch {
    return false;
  }
}
export function gravarDispensa(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    /* sem armazenamento: o aviso pode voltar na próxima visita */
  }
}

export function lembrarArea(area: Area): void {
  try {
    localStorage.setItem(AREA_KEY, area);
  } catch {
    /* sem armazenamento: o ícone abre pelo login guardado */
  }
}
export function areaLembrada(): Area | null {
  try {
    const v = localStorage.getItem(AREA_KEY);
    return v === "app" || v === "portal" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Aberto dentro de outro aplicativo (Instagram, Facebook, TikTok...): ali não dá para instalar.
 * No iPhone, navegador de verdade traz "Safari" no agente; o que vem sem ele é janela embutida.
 */
export function dentroDeOutroApp(ua: string): boolean {
  if (/Instagram|FBAN|FBAV|FB_IAB|FBIOS|TikTok|musical_ly|Bytedance|Snapchat|LinkedInApp|Twitter|Line\/|MicroMessenger|; wv\)/i.test(ua)) return true;
  return /iphone|ipad|ipod/i.test(ua) && !/Safari/i.test(ua);
}

/** Nada aberto por cima e nada sendo digitado: só então o aviso pode subir. */
export function telaOcupada(doc: Document = document): boolean {
  if (doc.querySelector('dialog[open]:not([data-folha="instalar"])')) return true;
  const a = doc.activeElement as HTMLElement | null;
  if (!a) return false;
  if (a.isContentEditable || a.tagName === "TEXTAREA") return true;
  return a.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "file"].includes((a as HTMLInputElement).type);
}

/** Há login neste aparelho: equipe (painel) ou tutor (portal, de qualquer creche). */
export function temLogin(area: Area, equipe: boolean): boolean {
  if (area === "app") return equipe;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("petsystem.tutor.") && localStorage.getItem(k)) return true;
    }
  } catch {
    /* sem armazenamento: trata como sem login */
  }
  return false;
}

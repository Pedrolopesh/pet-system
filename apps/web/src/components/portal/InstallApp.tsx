"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";

/**
 * Convite de instalação do PWA (PET-9). Só aparece dentro do portal autenticado: no
 * Android/Chrome usa o prompt nativo (beforeinstallprompt); no iPhone mostra a dica fixa de
 * "Adicionar à Tela de Início", porque o Safari não tem prompt. Some depois de instalado.
 */
type InstallPromptEvent = Event & { prompt: () => Promise<void> };

export const IOS_HINT = "No iPhone: Compartilhar > Adicionar à Tela de Início";

export function InstallApp() {
  // Estado inicial lido do navegador uma vez (client component): sem setState no efeito.
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches,
  );
  const [isIos] = useState(
    () => {
      if (typeof window === "undefined") return false;
      const ua = window.navigator.userAgent;
      return /iphone|ipad/i.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
    },
  );

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => (setInstalled(true), setPromptEvent(null));
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Já instalado, ou navegador que não oferece instalação (e não é iPhone): sem convite.
  if (installed || (!promptEvent && !isIos)) return null;

  async function install() {
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
    } catch {
      /* evento já usado pela folha de instalação */
    }
    setPromptEvent(null);
  }

  return (
    <section className="card panel install-card">
      <div className="row-between">
        <h3><Icon name="sparkle" size={16} /> Instalar aplicativo</h3>
      </div>
      <p className="muted small">Use o Pet System como um app na tela do celular, com ícone próprio.</p>
      {isIos ? (
        <p className="muted small ios-hint">{IOS_HINT}</p>
      ) : (
        <button className="btn" onClick={() => void install()}><Icon name="download" size={16} /> Instalar aplicativo</button>
      )}
    </section>
  );
}

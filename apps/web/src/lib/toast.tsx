"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";

type Tone = "ok" | "error" | "info";
/** `dialog` é a gaveta ou janela aberta no momento do erro: ela fica na camada de cima do navegador. */
type Toast = { id: number; text: string; tone: Tone; dialog: HTMLElement | null };
const ToastContext = createContext<((text: string, tone?: Tone) => void) | null>(null);

let next = 1;

/** Gaveta ou janela aberta agora (um <dialog> modal cobre tudo, inclusive o aviso do canto). */
function openDialog(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const all = document.querySelectorAll<HTMLElement>("dialog[open]");
  return all.length ? all[all.length - 1]! : null;
}

/**
 * Avisos rápidos no canto da tela (somem sozinhos). PET-139: o erro de quem está numa gaveta ou
 * janela aparece dentro dela, junto do botão de salvar, e não escondido atrás.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (text: string, tone: Tone = "ok") => {
      const id = next++;
      const dialog = tone === "error" ? openDialog() : null;
      setItems((all) => [...all.filter((t) => !(dialog && t.dialog === dialog)), { id, text, tone, dialog }]);
      setTimeout(() => dismiss(id), tone === "error" ? (dialog ? 12000 : 6000) : 3500);
    },
    [dismiss],
  );
  const value = useMemo(() => push, [push]);
  const corner = items.filter((t) => !t.dialog);
  const inside = items.filter((t) => t.dialog && t.dialog.isConnected);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {corner.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            <Icon name={t.tone === "error" ? "alert" : "check"} size={18} />
            <span>{t.text}</span>
            <button className="icon-btn" aria-label="Fechar aviso" onClick={() => dismiss(t.id)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
      {inside.map((t) =>
        createPortal(
          <p key={t.id} className="dialog-error" role="alert">
            <Icon name="alert" size={18} />
            <span>{t.text}</span>
            <button type="button" className="icon-btn" aria-label="Fechar aviso" onClick={() => dismiss(t.id)}>
              <Icon name="close" size={16} />
            </button>
          </p>,
          t.dialog!,
          String(t.id),
        ),
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast fora do ToastProvider");
  return ctx;
}

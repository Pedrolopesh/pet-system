"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/Icon";

/**
 * Gaveta à direita das telas da creche (FigCraft: "Registrar entrada", "Registrar saída" e afins).
 * <dialog> nativo: prende o foco, Esc fecha e o fundo fica parado. Fecha também pelo ícone ✕.
 * O rodapé (Cancelar e a ação) fica fixo embaixo.
 */
export function Drawer({
  open,
  title,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="cr-drawer"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="cr-drawer-box">
          <header>
            <h2>{title}</h2>
            <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
              <Icon name="close" />
            </button>
          </header>
          <div className="cr-drawer-body">{children}</div>
          {footer && <footer>{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

/** Botão de ação com estado de carregamento (padrão do escritório: botão carregando + aviso ao terminar). */
export function ActionButton({
  busy,
  children,
  className = "btn",
  ...rest
}: { busy?: boolean; children: ReactNode; className?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={className} disabled={busy || rest.disabled} aria-busy={busy || undefined}>
      {busy ? "Salvando…" : children}
    </button>
  );
}

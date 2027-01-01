"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { FaixaServico } from "@/components/CardServico";
import type { ServiceKind } from "@/components/design";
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
  servico,
  sheet,
  children,
}: {
  /** No celular abre como modal que sobe de baixo (padrão N2), em vez de gaveta. */
  sheet?: boolean;
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  /** O topo vira a faixa do serviço (mesma forma do card) e o corpo ganha o fundo tingido. */
  servico?: ServiceKind;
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
      className={sheet ? "cr-drawer sheet" : "cr-drawer"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="cr-drawer-box">
          {servico ? (
            <FaixaServico servico={servico}>
              <h2 className="cs-titulo-oculto">{title}</h2>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
                <Icon name="close" />
              </button>
            </FaixaServico>
          ) : (
            <header>
              <h2>{title}</h2>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
                <Icon name="close" />
              </button>
            </header>
          )}
          <div className={`cr-drawer-body${servico ? " cs-gaveta" : ""}`} data-servico={servico}>
            {children}
          </div>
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

"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/**
 * PET-85: painel que abre sobre a tela inteira, ancorado à direita, de altura toda. É um <dialog>
 * nativo: prende o foco, Esc dispara o cancelamento e a película é o ::backdrop, então a página atrás
 * não sai do lugar. Largura, cores da película, fundo e texto vêm dos tokens --panel-* (base.css),
 * que por padrão pegam os valores de marca — a tela "Marca" pode trocá-los depois.
 *
 * No celular (<960px) quem abre o menu é o drawer de sempre (.side + .scrim); este painel é o menu
 * do desktop e usa a mesma lista de itens (mesma lista vem de menuFor, no AppShell).
 */
export function Overlay({
  open,
  onClose,
  title,
  returnFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Botão que abriu o painel (o do menu): recebe o foco de volta quando ele fecha. */
  returnFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // o foco fica dentro do painel desde a abertura
      boxRef.current?.focus();
    } else if (!open && el.open) {
      el.close();
      if (wasOpen.current) returnFocus?.current?.focus();
    }
    wasOpen.current = open;
  }, [open, returnFocus]);

  return (
    <dialog
      ref={ref}
      className="overlay"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // clique na película (::backdrop) cai no próprio dialog
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="overlay-box" tabIndex={-1} ref={boxRef}>
          <header>
            <h2>{title}</h2>
            <button type="button" className="btn sm ghost" onClick={onClose}>
              Fechar
            </button>
          </header>
          <div className="overlay-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}
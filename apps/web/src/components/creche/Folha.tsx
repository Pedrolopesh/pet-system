"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ServiceIcon, SERVICE_LABEL, type ServiceKind } from "@/components/design";
import { Icon } from "@/components/Icon";

/**
 * Folha (ESTILO-A4, seção 3): abre por cima da tela, com o fundo escurecido e a tela de trás parada.
 * No celular sobe de baixo, largura toda, cantos de cima arredondados e puxador; a partir de 768 px
 * vira a gaveta lateral de 480 px. Cabeça de 68 px fixa (cor do serviço, ou branca sem pet) e
 * rodapé fixo de 84 px + safe-area, com até dois botões de 52 px.
 * <dialog> nativo: foco preso, Esc fecha e o foco volta a quem abriu. Fecha também pelo X e
 * tocando fora. Se houver algo digitado (`dirty`), pergunta antes de fechar.
 */
export function Folha({
  open,
  titulo,
  onClose,
  servico,
  subtitulo,
  nome,
  dirty = false,
  footer,
  cabeca,
  dataFolha,
  children,
}: {
  /** Marca a folha (ex.: "instalar") para quem precisa reconhecê-la no documento. */
  dataFolha?: string;
  open: boolean;
  titulo: string;
  onClose: () => void;
  /** Com pet, a cabeça usa a cor do serviço; sem pet, fica branca. */
  servico?: ServiceKind;
  /** Linha de situação sob o nome do serviço ("Na porta, chegou 9h08"). */
  subtitulo?: string;
  /** Nome que passa para a faixa ao rolar o corpo. */
  nome?: string;
  /** Há algo digitado: fechar pede confirmação. */
  dirty?: boolean;
  footer?: ReactNode;
  /** Cabeça própria (ícone do aplicativo e título em duas linhas) no lugar do nome do serviço. */
  cabeca?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pushedRef = useRef(false);
  const [rolada, setRolada] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setRolada(false);
      el.showModal();
      // Empurra um estado para o Voltar do aparelho fechar a folha, não sair da página.
      if (!pushedRef.current) {
        window.history.pushState({ folha: true }, "");
        pushedRef.current = true;
      }
    } else if (!open && el.open) {
      el.close();
      // Fechada por quem a abriu (ex.: depois de salvar): devolve o estado empurrado ao histórico.
      if (pushedRef.current) {
        pushedRef.current = false;
        window.history.back();
      }
    }
  }, [open]);
  useEffect(() => {
    const onPop = () => {
      if (pushedRef.current) {
        pushedRef.current = false;
        onClose();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [onClose]);

  const fechar = () => {
    if (dirty && !window.confirm("Há algo digitado. Fechar sem salvar?")) return;
    if (pushedRef.current) {
      pushedRef.current = false;
      onClose();
      window.history.back();
    } else {
      onClose();
    }
  };

  return (
    <dialog
      ref={ref}
      className="folha"
      aria-label={titulo}
      data-folha={dataFolha}
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
      onClick={(e) => e.target === ref.current && fechar()}
    >
      {open && (
        <div className="folha-caixa">
          <span className="folha-puxador" aria-hidden="true" />
          <header className={`folha-cabeca${rolada ? " rolada" : ""}${cabeca ? " livre" : ""}`} data-servico={servico}>
            {cabeca}
            {!cabeca && servico && <ServiceIcon service={servico} size={34} color="var(--cs-icone)" accent="var(--cs-icone-fundo)" />}
            {!cabeca && (
              <span className="folha-cabeca-txt">
                <span className="folha-servico">{servico ? SERVICE_LABEL[servico] : titulo}</span>
                {subtitulo && <small className="folha-sub">{subtitulo}</small>}
              </span>
            )}
            {nome && <span className="folha-nome">{nome}</span>}
            <button type="button" className="icon-btn folha-fechar" aria-label="Fechar" onClick={fechar}>
              <Icon name="close" />
            </button>
          </header>
          <div
            className="folha-corpo"
            onScroll={(e) => setRolada(e.currentTarget.scrollTop > 24)}
          >
            {children}
          </div>
          {footer && <footer className="folha-rodape">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

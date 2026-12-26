"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { abrirInstalacao, gravarDispensa, instalado, lembrarArea, lerDispensa, plataforma, useInstallState } from "@/lib/install";

/** Passo a passo do iPhone: o sistema não deixa abrir a janela de instalação por código. */
export const IOS_PASSOS: { icon: IconName; texto: string }[] = [
  { icon: "share", texto: "Toque em Compartilhar, na barra do Safari." },
  { icon: "addHome", texto: "Escolha Adicionar à Tela de Início." },
  { icon: "check", texto: "Toque em Adicionar. O ícone do Pet System aparece na tela." },
];

/** Telas de uso: o painel da equipe (/app) e o portal do tutor (/portal, com ou sem a creche na frente). */
export function telaDeUso(pathname: string): boolean {
  const [a = "", b = ""] = pathname.split("/").filter(Boolean);
  return a === "app" || a === "portal" || b === "portal";
}

const noop = () => () => {};
/** Verdadeiro só no navegador, depois de hidratar: o aviso depende do aparelho. */
const useNoAparelho = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * Aviso de instalação (PET-144): no primeiro acesso pelo celular, uma folha chama o Pet System de
 * aplicativo. Dá para fechar e ele só volta depois de 14 dias; não aparece no computador nem se já
 * estiver instalado.
 */
export function InstallSheet() {
  const pathname = usePathname();
  const noAparelho = useNoAparelho();
  const { event, installed } = useInstallState();
  const [fechado, setFechado] = useState(false);
  const [passos, setPassos] = useState(false);

  // O ícone do app abre na área em que a pessoa esteve por último (equipe: painel; tutor: portal).
  useEffect(() => {
    if (telaDeUso(pathname)) lembrarArea(pathname.startsWith("/app") ? "app" : "portal");
  }, [pathname]);

  if (!noAparelho || fechado || installed || !telaDeUso(pathname) || instalado() || lerDispensa()) return null;
  const nav = window.navigator;
  const sistema = plataforma(nav.userAgent, nav.maxTouchPoints > 1);
  const ios = sistema === "ios";
  // No Android só vale oferecer quando o Chrome liberou a instalação; no computador, nunca.
  if (!ios && !(sistema === "android" && event)) return null;

  const fechar = () => {
    gravarDispensa();
    setFechado(true);
  };
  const instalar = async () => {
    if (ios) return setPassos(true);
    if (await abrirInstalacao()) setFechado(true);
    else fechar();
  };

  return (
    <Modal
      open
      title={passos ? "Como instalar no iPhone" : "Instale o aplicativo"}
      onClose={fechar}
      footer={
        passos ? (
          <button type="button" className="btn" onClick={fechar}>Entendi</button>
        ) : (
          <>
            <button type="button" className="btn quiet" onClick={fechar}>Agora não</button>
            <button type="button" className="btn" onClick={() => void instalar()}><Icon name="download" size={16} /> Instalar</button>
          </>
        )
      }
    >
      <div className="install-sheet" data-testid="install-sheet">
        <span className="install-icon" aria-hidden="true"><img src="/icons/icon-192.png" alt="" width={56} height={56} /></span>
        {passos ? (
          <ol className="install-steps">
            {IOS_PASSOS.map((p, i) => (
              <li key={p.icon}>
                <span className="install-step-icon" aria-hidden="true"><Icon name={p.icon} size={22} /></span>
                <span><b>{i + 1}.</b> {p.texto}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>Coloque o Pet System na tela inicial do celular. Ele abre como um aplicativo, sem a barra do navegador, direto na sua área.</p>
        )}
      </div>
    </Modal>
  );
}

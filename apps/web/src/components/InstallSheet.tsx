"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Folha } from "@/components/creche/Folha";
import { Icon, type IconName } from "@/components/Icon";
import { tokens } from "@/lib/http";
import {
  abrirInstalacao,
  dentroDeOutroApp,
  gravarDispensa,
  instalado,
  lembrarArea,
  lerDispensa,
  plataforma,
  telaOcupada,
  temLogin,
  useInstallState,
} from "@/lib/install";
import { enderecoDoCaminho } from "@/lib/loja";
import { manifestoDaArea, portalPath } from "@/lib/manifesto";
import { nomeCurto, useMarca } from "@/lib/marca";

/** Passo a passo do iPhone (ESTILO-A4, seção 8): o sistema não deixa abrir a janela de instalação por código. */
export const IOS_PASSOS: { icon: IconName; titulo: string; apoio?: string; exemplo?: string; botao?: string }[] = [
  { icon: "share", titulo: "Toque em Compartilhar", apoio: "Não achou? Toque antes nos três pontos." },
  { icon: "addHome", titulo: "Escolha na lista", exemplo: "Adicionar à Tela de Início" },
  { icon: "check", titulo: "Toque em Adicionar", apoio: "No alto da tela, à direita.", botao: "Adicionar" },
];

/** O que a pessoa ganha ao instalar (Android). */
export const ANDROID_VANTAGENS = ["Abre com um toque, sem digitar endereço", "Usa a tela inteira do celular", "Não precisa da loja de aplicativos"];

/** Telas de uso: o painel da equipe (/app) e o portal do tutor (/portal, com ou sem a creche na frente). */
export function telaDeUso(pathname: string): boolean {
  const [a = "", b = ""] = pathname.split("/").filter(Boolean);
  return a === "app" || a === "portal" || b === "portal";
}

const temLoginDaEquipe = () => Boolean(tokens.refresh());

const noop = () => () => {};
/** Verdadeiro só no navegador, depois de hidratar: o aviso depende do aparelho. */
const useNoAparelho = () => useSyncExternalStore(noop, () => true, () => false);

/** Verdadeiro quando nada está aberto por cima e ninguém está digitando; acompanha o documento. */
function useTelaLivre(): boolean {
  const [livre, setLivre] = useState(false);
  useEffect(() => {
    const avaliar = () => setLivre(!telaOcupada());
    // Ao sair de um campo o foco passa por <body> antes de chegar ao próximo: avalia depois.
    const depois = () => void setTimeout(avaliar, 0);
    avaliar();
    document.addEventListener("focusin", avaliar);
    document.addEventListener("focusout", depois);
    const mo = new MutationObserver(avaliar);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    return () => {
      document.removeEventListener("focusin", avaliar);
      document.removeEventListener("focusout", depois);
      mo.disconnect();
    };
  }, []);
  return livre;
}

/**
 * Aviso de instalação (PET-144, desenho ESTILO-A4 quadro 06): depois do login, uma folha chama o app
 * da creche de aplicativo. Android: só quando o Chrome liberou a instalação (botão chama a janela do
 * sistema). iPhone: passos no Safari. Dentro de outro aplicativo (Instagram etc.): pede para abrir no
 * navegador. Fechar guarda a data e o aviso só volta depois de 14 dias. Nunca abre por cima de outra
 * folha nem de algo sendo digitado, e não aparece no computador nem se já estiver instalado.
 */
export function InstallSheet() {
  const pathname = usePathname();
  const noAparelho = useNoAparelho();
  const { event, installed } = useInstallState();
  const marca = useMarca();
  const livre = useTelaLivre();
  const [fechado, setFechado] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [dispensadoAntes] = useState(lerDispensa);

  const nome = marca ? nomeCurto(marca.name) : "";
  const nomeCompleto = marca?.name ?? "";

  // O aplicativo instalado abre na área de quem o instalou: o manifest da página já leva a área e,
  // no portal, a creche no endereço de abertura (no iPhone o app não vê o armazenamento do Safari).
  useEffect(() => {
    if (!telaDeUso(pathname)) return;
    const area = pathname.startsWith("/app") ? "app" : "portal";
    // Quem tem login de equipe não vira "portal" só por olhar a área do tutor.
    if (area === "app" || !temLoginDaEquipe()) lembrarArea(area);
    const path = portalPath(enderecoDoCaminho(pathname).prefixo, new URLSearchParams(window.location.search).get("loja") ?? "");
    const manifesto = manifestoDaArea(window.location.origin, area, path, nomeCompleto ? { name: nomeCompleto, short: nome } : undefined);
    const url = URL.createObjectURL(new Blob([JSON.stringify(manifesto)], { type: "application/manifest+json" }));
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const original = link?.getAttribute("href") ?? "/manifest.webmanifest";
    if (!link) {
      link = document.createElement("link");
      link.rel = "manifest";
      document.head.appendChild(link);
    }
    link.setAttribute("href", url);
    return () => {
      link.setAttribute("href", original);
      URL.revokeObjectURL(url);
    };
  }, [pathname, nome, nomeCompleto]);

  // Depois de fechado, a folha continua montada (open=false) para devolver o estado do histórico.
  if (!noAparelho || !livre || installed || !telaDeUso(pathname) || instalado() || dispensadoAntes) return null;
  const area = pathname.startsWith("/app") ? "app" : "portal";
  if (!temLogin(area, temLoginDaEquipe())) return null;
  const nav = window.navigator;
  const sistema = plataforma(nav.userAgent, nav.maxTouchPoints > 1);
  // Só no celular (iPhone ou Android); no computador, nunca.
  if (sistema === "outra") return null;
  const ios = sistema === "ios";
  const fora = dentroDeOutroApp(nav.userAgent);
  // Android só quando o Chrome já liberou a instalação (beforeinstallprompt).
  if (!fora && !ios && !event && !fechado) return null;
  const modo: "fora" | "ios" | "android" = fora ? "fora" : ios ? "ios" : "android";
  const navegador = ios ? "Safari" : "Chrome";
  const quem = nome || "Pet System";
  const icone = marca?.logo ?? "/icons/icon-192.png";

  const titulo = modo === "fora" ? `Abra no ${navegador}` : modo === "ios" ? `Coloque ${quem} na tela do iPhone` : `Instale o aplicativo ${quem}`;

  // X, tocar fora, Esc, Voltar e "Agora não" guardam a data; "Entendi" só fecha.
  const aoFechar = () => {
    gravarDispensa();
    setFechado(true);
  };
  const instalar = async () => {
    await abrirInstalacao();
    aoFechar();
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiado(true);
    } catch {
      /* sem permissão para copiar: os passos acima bastam */
    }
  };

  return (
    <Folha
      open={!fechado}
      titulo={titulo}
      dataFolha="instalar"
      onClose={aoFechar}
      cabeca={
        <>
          <span className="install-icon" aria-hidden="true">
            <img src={icone} alt="" width={64} height={64} />
          </span>
          <span className="install-titulo">{titulo}</span>
        </>
      }
      footer={
        <div className="install-acoes">
          {modo === "android" && (
            <button type="button" className="btn" onClick={() => void instalar()}>Instalar aplicativo</button>
          )}
          {modo === "ios" && (
            <button type="button" className="btn" onClick={() => setFechado(true)}>Entendi</button>
          )}
          {modo === "fora" && (
            <button type="button" className="btn" onClick={() => void copiar()}>{copiado ? "Endereço copiado" : "Copiar endereço"}</button>
          )}
          <button type="button" className="btn quiet" onClick={aoFechar}>Agora não</button>
        </div>
      }
    >
      <div className="install-sheet" data-testid="install-sheet" data-modo={modo}>
        {modo === "android" && (
          <>
            <p>Ele fica na tela inicial do celular, com o ícone da creche.</p>
            <ul className="install-vantagens">
              {ANDROID_VANTAGENS.map((v) => (
                <li key={v}>
                  <Icon name="check" size={20} />
                  <span>{v}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {modo === "ios" && (
          <>
            <p>São três toques, aqui mesmo no Safari.</p>
            <ol className="install-steps">
              {IOS_PASSOS.map((p, i) => (
                <li key={p.titulo}>
                  <span className="install-num" aria-hidden="true">{i + 1}</span>
                  <span className="install-passo">
                    <b>{p.titulo}</b>
                    {p.apoio && <small>{p.apoio}</small>}
                    {p.exemplo && (
                      <span className="install-exemplo">
                        <span>{p.exemplo}</span>
                        <Icon name="plus" size={20} />
                      </span>
                    )}
                  </span>
                  {p.botao ? <span className="install-pilula">{p.botao}</span> : !p.exemplo && <span className="install-step-icon" aria-hidden="true"><Icon name={p.icon} size={22} /></span>}
                </li>
              ))}
            </ol>
            <p>Depois, abra pelo ícone novo na tela de início.</p>
          </>
        )}
        {modo === "fora" && (
          <>
            <p>Você abriu este endereço dentro de outro aplicativo, e daqui não dá para instalar.</p>
            <ol className="install-steps">
              <li>
                <span className="install-num" aria-hidden="true">1</span>
                <span className="install-passo"><b>Toque nos três pontos</b><small>Ou no ícone de compartilhar, no canto da tela.</small></span>
              </li>
              <li>
                <span className="install-num" aria-hidden="true">2</span>
                <span className="install-passo"><b>Escolha Abrir no {navegador}</b><small>Depois é só entrar e seguir o aviso de instalar.</small></span>
              </li>
            </ol>
          </>
        )}
      </div>
    </Folha>
  );
}

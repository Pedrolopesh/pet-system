"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { instalado, plataforma } from "@/lib/install";
import { friendly } from "@/lib/messages";
import { tutorApi } from "@/lib/tutor";

/** "Agora não" fica guardado por loja: a folha não abre sozinha de novo, só pelo botão. */
const chaveRecusa = (slug: string) => `ps.avisos.recusados.${slug}`;

type Situacao = "carregando" | "ativos" | "pedir" | "bloqueados" | "iphone" | "sem-suporte";

function iphoneSemApp(): boolean {
  const nav = window.navigator;
  return plataforma(nav.userAgent, nav.maxTouchPoints > 1) === "ios" && !instalado();
}

const temPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function chaveEmBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const bruto = atob(base64);
  const bytes = new Uint8Array(bruto.length);
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

async function situacaoAtual(): Promise<Situacao> {
  if (iphoneSemApp()) return "iphone";
  if (!temPush()) return "sem-suporte";
  if (Notification.permission === "denied") return "bloqueados";
  if (Notification.permission !== "granted") return "pedir";
  const registro = await navigator.serviceWorker.getRegistration();
  return (await registro?.pushManager.getSubscription()) ? "ativos" : "pedir";
}

/** Avisos do carro no celular do tutor (PET-197, tela 10): pedir, bloqueado e iPhone sem o app. */
export function AtivarAvisos({ slug, petName }: { slug: string; petName: string }) {
  const [situacao, setSituacao] = useState<Situacao>("carregando");
  const [aberta, setAberta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState("");

  useEffect(() => {
    let vivo = true;
    // Sem chave de push na instalação (503) não há o que ativar: nada aparece e os avisos seguem por e-mail.
    Promise.resolve()
      .then(() => tutorApi.pushKey(slug))
      .then(situacaoAtual)
      .then(
        (s) => {
          if (!vivo) return;
          setSituacao(s);
          let recusou = false;
          try {
            recusou = localStorage.getItem(chaveRecusa(slug)) !== null;
          } catch {
            /* sem armazenamento: a folha pode abrir de novo */
          }
          if ((s === "pedir" || s === "iphone") && !recusou) setAberta(true);
        },
        () => vivo && setSituacao("sem-suporte"),
      );
    return () => {
      vivo = false;
    };
  }, [slug]);

  const agoraNao = useCallback(() => {
    try {
      localStorage.setItem(chaveRecusa(slug), "1");
    } catch {
      /* idem */
    }
    setAberta(false);
  }, [slug]);

  const ativar = useCallback(async () => {
    setOcupado(true);
    setFalha("");
    try {
      // Sem o app na tela de início, o iPhone não oferece push: os passos continuam na tela.
      if (iphoneSemApp() || !temPush()) {
        setFalha("Ainda não dá para ativar aqui. Abra o app pelo ícone novo, na tela de início, e toque em Ativar avisos.");
        return;
      }
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setSituacao(permissao === "denied" ? "bloqueados" : "pedir");
        return;
      }
      const { publicKey } = await tutorApi.pushKey(slug);
      const registro = await navigator.serviceWorker.ready;
      const inscricao =
        (await registro.pushManager.getSubscription()) ??
        (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(publicKey) }));
      await tutorApi.pushSubscribe(slug, inscricao.toJSON());
      setSituacao("ativos");
      setAberta(false);
    } catch (e) {
      setFalha(`${friendly(e)} Os avisos do carro continuam indo para o seu e-mail.`);
    } finally {
      setOcupado(false);
    }
  }, [slug]);

  if (situacao === "carregando" || situacao === "sem-suporte") return null;
  if (situacao === "ativos")
    return (
      <p className="tutor-avisos-ativos" role="status">
        <Icon name="check" size={14} /> Avisos do carro ativados neste celular.
      </p>
    );

  const titulo =
    situacao === "bloqueados"
      ? "Tudo bem: os avisos do carro vão para o seu e-mail"
      : situacao === "iphone"
        ? "No iPhone, os avisos só chegam com o app na tela de início"
        : "Quer saber quando o carro estiver chegando?";

  return (
    <>
      <button type="button" className="btn ghost tutor-avisos-abrir" onClick={() => setAberta(true)}>
        {situacao === "bloqueados" ? "Avisos bloqueados neste celular" : "Ativar avisos do carro"}
      </button>
      <Modal
        open={aberta}
        title={titulo}
        onClose={agoraNao}
        footer={
          situacao === "bloqueados" ? (
            <button type="button" className="btn" onClick={agoraNao}>Entendi</button>
          ) : (
            <>
              <button type="button" className="btn" disabled={ocupado} onClick={() => void ativar()}>
                {ocupado ? "Ativando…" : situacao === "iphone" ? "Já instalei, ativar avisos" : "Ativar avisos"}
              </button>
              <button type="button" className="btn ghost" onClick={agoraNao}>Agora não, mandar por e-mail</button>
            </>
          )
        }
      >
        {situacao === "pedir" && (
          <>
            <ul className="tutor-avisos-lista">
              <li><strong>O carro saiu da creche</strong><span>com a previsão do seu horário</span></li>
              <li><strong>Faltam 2 paradas</strong><span>para você descer com {petName}</span></li>
              <li><strong>Atraso de 15 min ou mais</strong><span>com a nova previsão</span></li>
            </ul>
            <p className="muted">O celular vai pedir sua permissão uma vez.</p>
          </>
        )}
        {situacao === "bloqueados" && (
          <p className="muted">
            Para receber no celular depois: abra os ajustes do navegador, toque em Notificações e permita para este app.
          </p>
        )}
        {situacao === "iphone" && (
          <>
            <ol className="tutor-avisos-passos">
              <li>No Safari, toque em Compartilhar, na barra de baixo</li>
              <li>Escolha Adicionar à Tela de Início</li>
              <li>Abra o app pelo ícone novo e toque em Ativar avisos</li>
            </ol>
            <p className="muted">Leva menos de um minuto e não ocupa espaço como um app da loja.</p>
          </>
        )}
        {falha && <p className="badge warn" role="alert">{falha}</p>}
      </Modal>
    </>
  );
}

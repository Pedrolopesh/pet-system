"use client";

import { DIARY_AUDIO_MAX_SECONDS } from "@petsystem/contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

/** "0:42" a partir de segundos. */
export const duracao = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Formato que o aparelho sabe gravar: WebM no Chrome e no Android, MP4 no Safari do iPhone. */
function pickType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

/**
 * Gravação de áudio ao postar (PET-234, tela 05): "Gravar áudio", "Ouvir" e a etiqueta "Gravado · 0:42".
 * Para sozinha em 3 minutos. O áudio só sai do aparelho quando a equipe publica o post.
 */
export function AudioRecorder({
  audio,
  onChange,
  transcricao,
  problema = null,
}: {
  /** Recusa do tamanho da gravação contra o limite da creche, mostrada junto do campo (PET-12). */
  problema?: string | null;
  audio: File | null;
  onChange: (file: File | null) => void;
  /** A creche ligou a transcrição: o aviso diz que o texto aparece depois de publicar. */
  transcricao: boolean;
}) {
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [duracaoFinal, setDuracaoFinal] = useState(0);
  const [erro, setErro] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const url = useMemo(() => (audio && typeof URL.createObjectURL === "function" ? URL.createObjectURL(audio) : ""), [audio]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);

  const parar = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  // Sair da tela com o microfone aberto deixa a luz do aparelho acesa: solta tudo.
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  async function gravar() {
    setErro("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErro("Este aparelho não grava áudio pelo navegador. Tente em outro celular ou navegador.");
      return;
    }
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setErro("Não deu para usar o microfone. Libere o acesso ao microfone nas permissões do navegador e tente de novo.");
      return;
    }
    stream.current = s;
    const type = pickType();
    const rec = new MediaRecorder(s, type ? { mimeType: type } : undefined);
    const pedacos: Blob[] = [];
    let inicio = Date.now();
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) pedacos.push(e.data);
    };
    rec.onstop = () => {
      s.getTracks().forEach((t) => t.stop());
      setGravando(false);
      const mime = rec.mimeType || type || "audio/webm";
      const ext = mime.includes("mp4") ? "m4a" : "webm";
      if (pedacos.length > 0) {
        setDuracaoFinal(Math.max(1, Math.round((Date.now() - inicio) / 1000)));
        onChange(new File(pedacos, `gravacao.${ext}`, { type: mime.split(";")[0] }));
      }
    };
    recorder.current = rec;
    inicio = Date.now();
    setSegundos(0);
    setGravando(true);
    rec.start();
    timer.current = setInterval(() => {
      const passou = Math.round((Date.now() - inicio) / 1000);
      setSegundos(passou);
      if (passou >= DIARY_AUDIO_MAX_SECONDS) parar();
    }, 500);
  }

  return (
    <section className="ficha-secao" aria-label="Áudio">
      <div className="diary-sec-topo">
        <h4>Áudio</h4>
        <span className="diary-sec-nota">{gravando ? `Gravando · ${duracao(segundos)}` : audio ? `Gravado · ${duracao(duracaoFinal)}` : "opcional"}</span>
      </div>
      <div className="audio-rec-acoes">
        {gravando ? (
          <button type="button" className="btn sm" onClick={parar}>
            <Icon name="check" size={16} /> Parar gravação
          </button>
        ) : (
          <button type="button" className="btn sm quiet" onClick={() => void gravar()}>
            <Icon name="mic" size={16} /> {audio ? "Gravar de novo" : "Gravar áudio"}
          </button>
        )}
        {audio && !gravando && (
          <button type="button" className="btn sm quiet" onClick={() => onChange(null)}>
            <Icon name="close" size={16} /> Tirar áudio
          </button>
        )}
      </div>
      {audio && url && !gravando && <audio src={url} controls aria-label="Ouvir o áudio gravado" className="audio-rec-player" />}
      <small className="muted diary-ajuda">
        Até {duracao(DIARY_AUDIO_MAX_SECONDS)}. O tutor ouve o áudio no dia do pet.
        {transcricao ? " O texto aparece depois de publicar e dá para corrigir no diário." : ""}
      </small>
      {(erro || problema) && <p className="error" role="alert">{erro || `${problema}. Grave de novo, com menos tempo.`}</p>}
    </section>
  );
}

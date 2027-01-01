"use client";

import type { DiaryMedia } from "@petsystem/contracts";
import { useState } from "react";
import { Icon } from "@/components/Icon";

/** Texto do espaço reservado de uma mídia que não carregou (link expirado, rede ou arquivo removido). */
export const MIDIA_NAO_CARREGOU = "Não foi possível carregar";

/**
 * Fotos e vídeos de um post (ESTILO-A4, seção 7). A área tem até 180 px de altura e as fotos cobrem
 * o espaço: uma usa a largura toda, duas ficam lado a lado e três ou mais usam uma grande e duas
 * pequenas, com "+N" na última. Tocar no "+N" abre todas. As cores vêm do tema da creche.
 */
export function MediaGrid({ media, small = false }: { media: DiaryMedia[]; small?: boolean }) {
  const [todas, setTodas] = useState(false);
  // Mídia que deu erro vira um espaço reservado, sem tirar o resto do post da tela.
  const [falhou, setFalhou] = useState<ReadonlySet<string>>(new Set());
  const marcarFalha = (id: string) => setFalhou((antes) => new Set(antes).add(id));
  const total = media.length;
  const resumo = !small && !todas && total > 3;
  const mostradas = resumo ? media.slice(0, 3) : media;
  const resto = total - 3;
  const sozinha = total <= 2;
  return (
    <ul className={`media-grid${small ? " small" : ""}${todas ? " todas" : ""}`} data-count={total} data-layout={small ? "mini" : total >= 3 && !todas ? "tres" : todas ? "todas" : String(total)}>
      {mostradas.map((m, i) => (
        <li key={m.id}>
          {falhou.has(m.id) ? (
            <div className="media-falhou" role="img" aria-label={`${m.kind === "video" ? "Vídeo" : "Foto"} ${i + 1}: ${MIDIA_NAO_CARREGOU}`}>
              <Icon name="alert" size={small ? 16 : 20} />
              {!small && <span>{MIDIA_NAO_CARREGOU}</span>}
            </div>
          ) : m.kind === "video" ? (
            <video src={m.url} controls={!small && sozinha} muted={small || !sozinha} preload="metadata" playsInline aria-label={`Vídeo ${i + 1}`} onError={() => marcarFalha(m.id)} />
          ) : (
            <img src={m.url} alt={`Foto ${i + 1}`} loading="lazy" onError={() => marcarFalha(m.id)} />
          )}
          {resumo && i === 2 && (
            <button type="button" className="media-mais" aria-label={`Ver mais ${resto} ${resto === 1 ? "mídia" : "mídias"}`} onClick={() => setTodas(true)}>
              +{resto}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

const DAY = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const DAY_CURTO = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const DAY_DO_MES = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });

/** "terça-feira, 10 de novembro de 2026" a partir de AAAA-MM-DD. */
export const dayTitle = (day: string): string => DAY.format(new Date(`${day}T12:00:00`));

/** Título do dia no diário da creche: "Hoje, 26 de dezembro"; outros dias sem o ano se forem deste ano. */
export function dayTitleDiario(day: string, hoje: string): string {
  const d = new Date(`${day}T12:00:00`);
  if (day === hoje) return `Hoje, ${DAY_DO_MES.format(d)}`;
  return day.slice(0, 4) === hoje.slice(0, 4) ? DAY_CURTO.format(d) : DAY.format(d);
}

/** Hora do post como no desenho: "10h42". */
export const horaDoPost = (iso: string): string =>
  new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(":", "h");

/** Agrupa os posts por dia, mantendo a ordem em que chegam (mais novo primeiro). */
export function groupByDay<T extends { day: string }>(posts: T[]): { day: string; posts: T[] }[] {
  const groups: { day: string; posts: T[] }[] = [];
  for (const post of posts) {
    const last = groups[groups.length - 1];
    if (last && last.day === post.day) last.posts.push(post);
    else groups.push({ day: post.day, posts: [post] });
  }
  return groups;
}

import type { DiaryMedia } from "@petsystem/contracts";

/** Fotos e vídeos de um post, em grade. As cores vêm do tema da creche (variáveis do CSS). */
export function MediaGrid({ media, small = false }: { media: DiaryMedia[]; small?: boolean }) {
  return (
    <ul className={`media-grid${small ? " small" : ""}`} data-count={media.length}>
      {media.map((m, i) => (
        <li key={m.id}>
          {m.kind === "video" ? (
            <video src={m.url} controls={!small} muted={small} preload="metadata" playsInline aria-label={`Vídeo ${i + 1}`} />
          ) : (
            <img src={m.url} alt={`Foto ${i + 1}`} loading="lazy" />
          )}
        </li>
      ))}
    </ul>
  );
}

const DAY = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** "terça-feira, 10 de novembro de 2026" a partir de AAAA-MM-DD. */
export const dayTitle = (day: string): string => DAY.format(new Date(`${day}T12:00:00`));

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

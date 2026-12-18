"use client";

import type { TutorDiaryPost } from "@petsystem/contracts";
import { useEffect, useState } from "react";
import { dayTitle, groupByDay, MediaGrid } from "@/components/DiaryMedia";
import { EmptyState, Skeletons } from "@/components/ui";
import { friendly } from "@/lib/messages";
import { tutorApi } from "@/lib/tutor";

/** Diário de fotos e vídeos dos pets do tutor: só leitura, mais novo primeiro, com a data de cada dia. */
export function TutorDiary({ slug }: { slug: string }) {
  const [posts, setPosts] = useState<TutorDiaryPost[] | null>(null);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    tutorApi.diary(slug).then(setPosts, (e) => setFailure(friendly(e)));
  }, [slug]);

  if (failure) return <EmptyState icon="alert" title="Não deu para abrir o diário" text={failure} />;
  if (!posts) return <Skeletons count={2} height={180} />;
  if (posts.length === 0)
    return <EmptyState icon="camera" title="Ainda não tem fotos" text="Quando a creche postar fotos e vídeos do seu pet, elas aparecem aqui." />;

  return (
    <div className="tutor-diary">
      {groupByDay(posts).map((g) => (
        <section key={g.day} className="card panel" aria-label={dayTitle(g.day)}>
          <h3 className="diary-day-title">{dayTitle(g.day)}</h3>
          {g.posts.map((p) => (
            <article key={p.id} className="tutor-post">
              <h4>{p.pets.map((pet) => pet.name).join(" e ")}</h4>
              <MediaGrid media={p.media} />
              {p.caption && <p className="diary-caption">{p.caption}</p>}
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

"use client";

import type { CalendarItem, TutorDiaryPost } from "@petsystem/contracts";
import { useEffect, useMemo, useState } from "react";
import { horaDoPost, MediaGrid } from "@/components/DiaryMedia";
import { Icon } from "@/components/Icon";
import { EmptyState, Skeletons } from "@/components/ui";
import { addDays, toDay, weekStart } from "@/lib/dates";
import { friendly } from "@/lib/messages";
import { tutorApi } from "@/lib/tutor";

const SEMANA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const MES = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const DIA_MES = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });
const data = (day: string) => new Date(`${day}T12:00:00`);
const diaMes = (day: string) => DIA_MES.format(data(day));
const tituloMes = (month: string) => {
  const t = MES.format(data(`${month}-01`));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const outroMes = (month: string, n: number) => {
  const d = data(`${month}-01`);
  d.setMonth(d.getMonth() + n);
  return toDay(d).slice(0, 7);
};

/** Semanas do mês, de segunda a domingo, completadas com os dias vizinhos. */
export function diasDoMes(month: string): string[] {
  const inicio = weekStart(`${month}-01`);
  const dias: string[] = [];
  for (let d = inicio; dias.length % 7 !== 0 || d.slice(0, 7) <= month; d = addDays(d, 1)) dias.push(d);
  return dias;
}

const itensDoDia = (itens: CalendarItem[], day: string) => itens.filter((i) => i.startDay <= day && day <= (i.endDay ?? i.startDay));

function resumo(posts: TutorDiaryPost[]): string {
  const midias = posts.flatMap((p) => p.media);
  const fotos = midias.filter((m) => m.kind !== "video").length;
  const videos = midias.length - fotos;
  const contagem = [fotos ? `${fotos} ${fotos === 1 ? "foto" : "fotos"}` : "", videos ? `${videos} ${videos === 1 ? "vídeo" : "vídeos"}` : ""]
    .filter(Boolean)
    .join(" e ");
  const legendas = posts.map((p) => p.caption.trim()).filter(Boolean).join(" · ");
  return [legendas, contagem].filter(Boolean).join(" · ");
}

/** Calendário do pet no portal do tutor (PET-228, PET-190 tela 02): o mês, a semana e o dia aberto. */
export function TutorCalendario({ slug, pets }: { slug: string; pets: { id: string; name: string }[] }) {
  const [petId, setPetId] = useState(pets[0]?.id ?? "");
  const [posts, setPosts] = useState<{ petId: string; lista: TutorDiaryPost[] } | null>(null);
  const [itens, setItens] = useState<CalendarItem[]>([]);
  const [falha, setFalha] = useState("");
  const [hoje] = useState(() => toDay(new Date()));
  const [mes, setMes] = useState(() => toDay(new Date()).slice(0, 7));
  const [aberto, setAberto] = useState<string | null>(null);
  const pet = pets.find((p) => p.id === petId) ?? pets[0];

  useEffect(() => {
    if (!petId) return;
    let vivo = true;
    tutorApi.diary(slug, petId).then(
      (lista) => vivo && setPosts({ petId, lista }),
      (e) => vivo && setFalha(friendly(e)),
    );
    return () => {
      vivo = false;
    };
  }, [slug, petId]);

  useEffect(() => {
    let vivo = true;
    // Sem o calendário da creche a tela continua: só não marca os dias especiais.
    tutorApi.calendar(slug).then(
      (lista) => vivo && setItens(lista),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [slug]);

  const porDia = useMemo(() => {
    const mapa = new Map<string, TutorDiaryPost[]>();
    for (const p of posts?.lista ?? []) mapa.set(p.day, [...(mapa.get(p.day) ?? []), p]);
    return mapa;
  }, [posts]);

  if (!pet) return <EmptyState icon="paw" title="Nenhum pet cadastrado" text="Cadastre seu pet para ver o calendário." />;
  if (falha) return <EmptyState icon="alert" title="Não deu para abrir o calendário" text={falha} />;
  if (!posts || posts.petId !== petId) return <Skeletons count={2} height={180} />;

  if (aberto) {
    const doDia = porDia.get(aberto) ?? [];
    return (
      <section className="card panel tutor-cal-dia" aria-label={`${diaMes(aberto)} de ${pet.name}`}>
        <button type="button" className="btn sm quiet" onClick={() => setAberto(null)}>
          <Icon name="left" size={16} /> Voltar ao calendário
        </button>
        <h2>{diaMes(aberto)} · {pet.name}</h2>
        {itensDoDia(itens, aberto).map((i) => (
          <p key={i.id}>
            <span className="badge info">{i.title}</span> {i.description}
          </p>
        ))}
        {doDia.length === 0 && <p className="muted">Nenhuma foto ou vídeo neste dia.</p>}
        {doDia.map((p) => (
          <article key={p.id} className="tutor-post">
            <h3>{horaDoPost(p.createdAt)}</h3>
            <MediaGrid media={p.media} />
            {p.caption && <p className="diary-caption">{p.caption}</p>}
          </article>
        ))}
      </section>
    );
  }

  const segunda = weekStart(hoje);
  const semana = Array.from({ length: 7 }, (_, i) => addDays(segunda, i)).filter((d) => d <= hoje).reverse();

  return (
    <div className="tutor-cal">
      <header>
        <h2>Calendário de {pet.name}</h2>
        <p className="muted">Histórico por dia · fotos e vídeos</p>
      </header>
      {pets.length > 1 && (
        <label className="field">
          <span>Pet</span>
          <select className="select" value={petId} onChange={(e) => setPetId(e.target.value)}>
            {pets.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      <section className="card panel tutor-cal-mes" aria-label={tituloMes(mes)}>
        <header>
          <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => setMes(outroMes(mes, -1))}>
            <Icon name="left" size={16} />
          </button>
          <h3>{tituloMes(mes)}</h3>
          <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => setMes(outroMes(mes, 1))}>
            <Icon name="right" size={16} />
          </button>
        </header>
        <div className="tutor-cal-grade">
          {SEMANA.map((s) => (
            <span key={s} className="tutor-cal-sem" aria-hidden="true">{s}</span>
          ))}
          {diasDoMes(mes).map((d) => {
            const tem = porDia.has(d);
            const especiais = itensDoDia(itens, d);
            const nome = [diaMes(d), d === hoje ? "hoje" : "", tem ? "com registro" : "sem registro", ...especiais.map((i) => i.title)];
            return (
              <button
                key={d}
                type="button"
                className={`tutor-cal-d${d.slice(0, 7) !== mes ? " fora" : ""}${d === hoje ? " hoje" : ""}${especiais.length ? " especial" : ""}`}
                aria-label={nome.filter(Boolean).join(", ")}
                onClick={() => setAberto(d)}
              >
                {Number(d.slice(8))}
                {tem && <i className="tutor-cal-ponto" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <p className="muted small">Ponto = dia com foto ou vídeo. Toque num dia para abrir o dia do pet.</p>
      </section>
      <section aria-label="Esta semana">
        <h3>Esta semana</h3>
        <ul className="tutor-list">
          {semana.map((d) => {
            const doDia = porDia.get(d) ?? [];
            const texto = [...itensDoDia(itens, d).map((i) => i.title), resumo(doDia)].filter(Boolean).join(" · ");
            return (
              <li key={d}>
                <button type="button" className="card panel tutor-cal-item" onClick={() => setAberto(d)}>
                  <strong>{diaMes(d)}</strong>
                  <span className={`badge ${d === hoje || doDia.length ? "info" : "gray"}`}>
                    {d === hoje ? "Hoje" : doDia.length ? "Com registro" : "Sem registro"}
                  </span>
                  <span className="muted">{texto || "Nenhuma foto ou vídeo neste dia."}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <button type="button" className="btn tutor-cal-hoje" onClick={() => setAberto(hoje)}>Abrir dia de hoje</button>
    </div>
  );
}

import type { ReactNode } from "react";
import { Icon } from "./Icon";

/**
 * Peças do Design A (Porta de Entrada). Cores só por tokens; os cachorros usam os
 * mesmos paths e a mesma escala do desenho aprovado (telas.py: Filhotes 0,44,
 * Pequenos 0,58, Médios 0,78, Grandes 1,0 em relação ao pastor).
 */

export type ServiceKind = "creche" | "hotel" | "banho";
export const SERVICE_LABEL: Record<ServiceKind, string> = { creche: "Creche", hotel: "Hotel", banho: "Banho" };
export const SERVICE_VAR: Record<ServiceKind, string> = {
  creche: "var(--svc-creche)",
  hotel: "var(--svc-hotel)",
  banho: "var(--svc-banho)",
};
export const SERVICE_SOFT_VAR: Record<ServiceKind, string> = {
  creche: "var(--svc-creche-soft)",
  hotel: "var(--svc-hotel-soft)",
  banho: "var(--svc-banho-soft)",
};

export type Turma = "Filhotes" | "Pequenos" | "Médios" | "Grandes";
export const TURMAS: Turma[] = ["Filhotes", "Pequenos", "Médios", "Grandes"];
/** Altura relativa ao pastor (DESIGN.md, escala por porte). */
export const TURMA_SCALE: Record<Turma, number> = { Filhotes: 0.44, Pequenos: 0.58, Médios: 0.78, Grandes: 1 };

const DESENHO: Record<string, string> = {
  caramelo: "#c98a4b",
  caramelo2: "#b0743a",
  mel: "#e2b578",
  creme: "#eed9b7",
  preto: "#35302f",
  cinza: "#929da1",
  chocolate: "#7a4e37",
  branco: "#f4eadb",
  branco2: "#dccdb8",
  rosa: "#d98e86",
  trama: "#a9c6cb",
  traco: "#231c1a",
  tinta: "#17313b",
};

/** Imagem do serviço (grade 32): bola = creche, casinha = hotel, banheira = banho. */
export function ServiceIcon({ service, size = 20, color: forced, accent = "#fff" }: { service: ServiceKind; size?: number; color?: string; accent?: string }) {
  const color = forced ?? SERVICE_VAR[service];
  if (service === "creche")
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="14" fill={color} />
        <path d="M6 6.5 C13 11 13 21 6 25.5 M26 6.5 C19 11 19 21 26 25.5" fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  if (service === "hotel")
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 2 L31 15 L28.5 17.5 L27 16.2 V30 H5 V16.2 L3.5 17.5 L1 15 Z" fill={color} />
        <path d="M10.5 30 V21.5 C10.5 14.5 21.5 14.5 21.5 21.5 V30 Z" fill={accent} />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <ellipse cx="7" cy="10.5" rx="3.4" ry="3.4" fill={color} />
      <ellipse cx="16.5" cy="7" rx="5" ry="5" fill={color} />
      <ellipse cx="25.5" cy="11" rx="2.8" ry="2.8" fill={color} />
      <path d="M0.5 16 H31.5 V20 H29.5 C29.5 26.5 26.5 30 21.5 30 H10.5 C5.5 30 2.5 26.5 2.5 20 H0.5 Z" fill={color} />
    </svg>
  );
}

/** Selo de serviço: imagem + nome na cor do serviço, fundo suave. */
export function ServiceBadge({ service, label }: { service: ServiceKind; label?: string }) {
  return (
    <span className="design-service-badge" style={{ background: SERVICE_SOFT_VAR[service], color: SERVICE_VAR[service] }}>
      <ServiceIcon service={service} size={16} />
      {label ?? SERVICE_LABEL[service]}
    </span>
  );
}

export function StatusBadge({ kind, children }: { kind: "sucesso" | "atencao" | "erro" | "tinta"; children: ReactNode }) {
  const icon = kind === "sucesso" ? "check" : kind === "atencao" ? "alert" : kind === "erro" ? "close" : "clock";
  return (
    <span className={`design-status design-status-${kind}`}>
      <Icon name={icon} size={14} />
      {children}
    </span>
  );
}

/** Etiqueta de guia: papel branco, canto cortado, furo e nome em Montserrat. */
export function GuideTag({
  name,
  line,
  service,
  alert = false,
  selected = false,
  compact = false,
}: {
  name: string;
  line: string;
  service?: ServiceKind;
  alert?: boolean;
  selected?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={`guide-tag${compact ? " compact" : ""}${selected ? " selected" : ""}${alert ? " alert" : ""}`}>
      <span className="guide-tag-hole" aria-hidden="true" />
      <strong>{name}</strong>
      <span className="guide-tag-line">
        {service && <ServiceIcon service={service} size={15} />}
        {line}
      </span>
    </div>
  );
}

/** Placa de turma: imagem do serviço, cachorro do porte e nome escrito. */
export function TurmaPlate({ turma, count, service }: { turma: Turma | "Hotel" | "Só banho" | "Sem turma"; count?: number; service?: ServiceKind }) {
  const svc: ServiceKind = service ?? (turma === "Hotel" ? "hotel" : turma === "Só banho" ? "banho" : "creche");
  const dog = (TURMAS as string[]).includes(turma) ? (turma as Turma) : null;
  // "Sem turma" não é um serviço: placa neutra, sem o ícone nem a cor da creche.
  const neutral = turma === "Sem turma";
  return (
    <div className={neutral ? "turma-plate neutral" : "turma-plate"}>
      {!neutral && (
        <span className="turma-plate-service" style={{ background: SERVICE_VAR[svc] }}>
          <ServiceIcon service={svc} size={20} color="#fff" accent={SERVICE_VAR[svc]} />
        </span>
      )}
      {dog && <DogBySize turma={dog} height={Math.round(46 * TURMA_SCALE[dog])} />}
      <span className="turma-plate-name">
        {turma}
        {count !== undefined ? ` · ${count}` : ""}
      </span>
    </div>
  );
}

/** Fita do serviço: faixa na cor do serviço, com costura tracejada. */
export function ServiceRibbon({ service, children }: { service: ServiceKind; children?: ReactNode }) {
  return (
    <div className="service-ribbon" style={{ background: SERVICE_VAR[service] }}>
      {children}
    </div>
  );
}

/** Guia da casa: trilho tracejado na cor de destaque da creche. */
export function GuideRail() {
  return <div className="guide-rail" aria-hidden="true" />;
}

/** Etiqueta pequena de preço, no mesmo papel da etiqueta de guia. */
export function PriceTag({ value }: { value: string }) {
  return (
    <span className="price-tag">
      <span className="price-tag-hole" aria-hidden="true" />
      {value}
    </span>
  );
}

/* Cachorros de corpo inteiro, paths do desenho aprovado (telas.py, CORPO). */
type Layer = [path: string, fill: string] | [path: string, fill: null, stroke: string, width: number];
const CORPO: Record<Turma, { w: number; h: number; layers: Layer[] }> = {
  Grandes: {
    w: 128,
    h: 116,
    layers: [
      ["M24 56 C10 62 3 80 5 98 C13 100 21 90 25 78 C28 70 31 66 35 62 Z", "preto"],
      ["M42 70 C44 84 50 88 48 96 L46 112 V116 H57 C57 112 55 110 54 109 L59 90 C62 80 62 74 60 68 Z", "caramelo2"],
      ["M80 66 L83 112 V116 H94 C94 112 91 110 90 109 L93 66 Z", "caramelo2"],
      ["M22 58 C24 46 38 42 54 42 L80 36 C94 36 101 48 98 62 C95 74 86 79 74 79 L50 75 C32 78 20 72 22 58 Z", "caramelo"],
      ["M22 58 C19 74 27 80 28 88 C24 97 23 103 23 110 V116 H35 C35 112 33 110 32 109 L38 92 C47 86 52 76 50 62 Z", "caramelo"],
      ["M86 58 L88 110 V116 H100 C100 112 97 110 96 109 L99 58 Z", "caramelo"],
      ["M74 42 C80 34 84 28 86 20 L108 34 C104 44 101 52 98 64 C90 66 80 56 74 42 Z", "caramelo"],
      ["M23 60 C24 46 38 41 54 41 L76 37 C82 32 85 26 87 18 L93 26 C92 40 90 52 82 62 C66 68 52 60 38 64 C30 66 24 66 23 60 Z", "preto"],
      ["M96 14 L101 0 L107 17 Z", "caramelo2"],
      ["M85 20 C87 11 97 9 104 13 L109 20 L124 26 C128 29 127 36 122 37 L106 40 C94 42 84 34 85 20 Z", "caramelo"],
      ["M108 19 L124 26 C128 29 127 36 122 37 L109 39 C105 33 105 25 108 19 Z", "preto"],
      ["M86 20 L87 0 L100 13 Z", "preto"],
      ["M103 21 L103 21.1", null, "traco", 4.6],
      ["M80 43 C86 51 92 55 99 56", null, "tinta", 4.6],
    ],
  },
  Médios: {
    w: 116,
    h: 104,
    layers: [
      ["M22 52 C12 42 8 26 13 10 C15 5 20 6 20 11 C18 24 24 36 34 45 Z", "preto"],
      ["M11.4 18 C11.5 14 12 12 13 10 C15 5 20 6 20 11 L19.6 18 Z", "branco2"],
      ["M36 70 L39 100 V104 H50 C50 100 48 98 47 97 L49 70 Z", "branco2"],
      ["M70 70 L72 100 V104 H83 C83 100 81 98 80 97 L82 70 Z", "branco2"],
      ["M18 58 C18 44 34 41 50 42 L76 39 C91 40 95 52 93 64 C91 77 82 83 68 83 L42 80 C26 82 18 72 18 58 Z", "caramelo"],
      ["M42 74 C56 77 68 74 80 60 L94 58 C93 74 84 84 68 84 L46 81 Z", "branco"],
      ["M18 56 C15 72 23 77 25 84 L24 98 V104 H36 C36 100 34 98 33 97 L37 85 C45 79 47 70 45 58 Z", "caramelo"],
      ["M25 85 L24 98 V104 H36 C36 100 34 98 33 97 L36.5 86 Z", "branco"],
      ["M77 62 L79 98 V104 H91 C91 100 89 98 88 97 L91 62 Z", "branco"],
      ["M26 45 C38 40 62 41 76 38 C80 46 78 58 68 62 C54 64 40 64 30 60 C24 56 22 50 26 45 Z", "preto"],
      ["M70 44 C75 38 77 32 78 26 L99 40 C97 48 95 54 93 62 C84 62 74 56 70 44 Z", "caramelo"],
      ["M77 25 C77 10 95 6 102 16 L106 23 C112 24 115 28 114 35 C113 41 109 43 103 43 L94 44 C84 44 77 36 77 25 Z", "caramelo"],
      ["M106 23 C112 24 115 28 114 35 C113 41 109 43 103 43 L95 44 C95 34 98 22 102 16 Z", "branco"],
      ["M84 16 C74 18 69 34 73 47 C78 54 89 50 91 39 C93 29 93 16 84 16 Z", "chocolate"],
      ["M98.5 23.5 L98.5 23.6", null, "traco", 4.6],
      ["M110.5 26.5 L112 27", null, "traco", 5.4],
      ["M76 53 C82 57 88 58 94 57", null, "tinta", 4.6],
    ],
  },
  Pequenos: {
    w: 92,
    h: 90,
    layers: [
      ["M32 66 L33 87 V90 H41 L39 66 Z", "caramelo2"],
      ["M56 66 L57 87 V90 H65 L63 66 Z", "caramelo2"],
      ["M39 54 m-26 0 a26 21 0 1 0 52 0 a26 21 0 1 0 -52 0", "caramelo"],
      ["M25 35 m-15 0 a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0", "mel"],
      ["M22 64 L24 87 V90 H32 L32 66 Z", "caramelo"],
      ["M47 66 L48 87 V90 H56 L55 66 Z", "caramelo"],
      ["M58 42 m-23 0 a23 25 0 1 0 46 0 a23 25 0 1 0 -46 0", "mel"],
      ["M65 49 m-12 0 a12 15 0 1 0 24 0 a12 15 0 1 0 -24 0", "creme"],
      ["M50 18 L51 3 L62 12 Z", "caramelo2"],
      ["M64 12 L70 2 L74 17 Z", "caramelo2"],
      ["M62 26 m-15 0 a15 14 0 1 0 30 0 a15 14 0 1 0 -30 0", "caramelo"],
      ["M70 23 C78 23 86 26 87 30 C87 34 80 37 70 36 C64 34 64 25 70 23 Z", "branco"],
      ["M68 23.5 L68 23.6", null, "traco", 5],
      ["M84.5 28.4 L85.5 28.7", null, "traco", 5.4],
    ],
  },
  Filhotes: {
    w: 72,
    h: 84,
    layers: [
      ["M14 74 C4 74 0 66 2 60 C8 60 14 64 20 68 Z", "caramelo"],
      ["M34 40 C18 44 10 60 12 76 C13 82 18 84 24 84 H52 C58 76 60 56 54 42 Z", "caramelo"],
      ["M42 54 C40 66 42 74 42 80 V84 H57 C57 80 54 78 53 77 L55 54 Z", "caramelo"],
      ["M16 72 C18 60 34 60 36 72 L37 79 C41 79 43 81 43 84 H22 C17 82 15 78 16 72 Z", "caramelo2"],
      ["M42 48 C48 54 54 54 57 48 C58 58 56 66 52 70 C46 66 42 58 42 48 Z", "creme"],
      ["M16 26 C16 8 30 2 42 3 C54 4 60 12 61 21 C68 22 72 26 71 32 C70 39 64 41 57 41 C52 47 44 49 37 48 C24 47 16 40 16 26 Z", "caramelo"],
      ["M61 21 C68 22 72 26 71 32 C70 39 64 41 57 41 C51 38 50 24 61 21 Z", "creme"],
      ["M27 9 C16 10 9 22 11 35 C14 42 25 40 28 32 C31 24 35 12 27 9 Z", "chocolate"],
      ["M48 22.5 L48 22.6", null, "traco", 6.4],
      ["M66.5 25.4 L68 25.8", null, "traco", 6],
      ["M31 47 C38 51 46 51 53 46", null, "tinta", 4.4],
    ],
  },
};

/** Cachorro de corpo inteiro na escala do porte (altura em px do cachorro desenhado). */
export function DogBySize({ turma, height = 46, silhouette = false }: { turma: Turma; height?: number; silhouette?: boolean }) {
  const def = CORPO[turma];
  const scale = height / def.h;
  return (
    <svg
      className="dog-by-size"
      width={Math.round(def.w * scale)}
      height={height}
      viewBox={`0 0 ${def.w} ${def.h}`}
      aria-hidden="true"
      role="img"
      aria-label={turma}
    >
      {def.layers.map(([d, fill, stroke, width], i) =>
        fill ? (
          <path key={i} d={d} fill={silhouette ? DESENHO.trama : DESENHO[fill]} />
        ) : (
          <path key={i} d={d} fill="none" stroke={DESENHO[stroke as string]} strokeWidth={width as number} strokeLinecap="round" />
        ),
      )}
    </svg>
  );
}

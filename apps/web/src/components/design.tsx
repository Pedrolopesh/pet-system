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

/** Etiqueta de guia: papel branco, canto cortado, furo e nome em Nunito Sans. */
export function GuideTag({
  name,
  line,
  service,
  alert = false,
  selected = false,
  compact = false,
  portrait,
  clasp,
  tone,
  note,
}: {
  name: string;
  line: string;
  /** Aviso neutro à parte (ex.: "Banho 13h35"), numa linha só. */
  note?: string;
  service?: ServiceKind;
  alert?: boolean;
  selected?: boolean;
  compact?: boolean;
  /** Retrato do pet, à direita da etiqueta (desenho 01). */
  portrait?: ReactNode;
  /** Fecho que prende a etiqueta ao trilho; aberto quando falta algo. */
  clasp?: "closed" | "open";
  /** Cor do alerta: perigo (vacina vencida) ou atenção (falta termo). Sempre com o motivo escrito. */
  tone?: "perigo" | "atencao";
}) {
  return (
    <div className={`guide-tag${compact ? " compact" : ""}${selected ? " selected" : ""}${alert ? " alert" : ""}${alert && tone ? ` tone-${tone}` : ""}`}>
      <span className="guide-tag-hole" aria-hidden="true" />
      {clasp && (
        <span className="guide-tag-clasp" data-clasp={clasp}>
          <Clasp open={clasp === "open"} width={compact ? 32 : 38} />
        </span>
      )}
      <strong>{name}</strong>
      <span className="guide-tag-line">
        {service && !alert && <ServiceIcon service={service} size={15} />}
        {line}
      </span>
      {note && <span className="guide-tag-note">{note}</span>}
      {portrait && <span className="guide-tag-portrait">{portrait}</span>}
    </div>
  );
}

/** Placa de turma: imagem do serviço, cachorro do porte e nome escrito. */
export function TurmaPlate({ turma, count, service }: { turma: Turma | "Hotel" | "Banho" | "Sem turma"; count?: number; service?: ServiceKind }) {
  const svc: ServiceKind = service ?? (turma === "Hotel" ? "hotel" : turma === "Banho" ? "banho" : "creche");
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

/* Retratos de cabeça (telas.py, pet(): grade 60 x 56, base reta). O cadastro não guarda pelagem,
   então a cabeça e as cores saem de uma conta fixa sobre o id do pet: o mesmo pet sempre ganha o mesmo retrato. */
type Head = "caida" | "empe" | "peludo" | "gato" | "bulldog";
const COATS: [string, string][] = [
  ["caramelo", "chocolate"],
  ["branco", "caramelo"],
  ["preto", "preto"],
  ["cinza", "branco"],
  ["creme", "caramelo"],
  ["chocolate", "creme"],
  ["cinza", "preto"],
  ["caramelo", "creme"],
];
const hashOf = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Raça → ilustração (PET-177): espécie manda, raça refina. Sem raça, vale o genérico da espécie. */
type BreedPortrait = { head: Head; coat: string; coat2: string; tamanho: "grande" | "pequeno" | "medio" };
const normBreed = (b: string) => b.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const BREED_PORTRAIT: Record<string, BreedPortrait> = {
  spitz: { head: "peludo", coat: "branco", coat2: "creme", tamanho: "pequeno" },
  "spitz alemao": { head: "peludo", coat: "branco", coat2: "creme", tamanho: "pequeno" },
  pomerania: { head: "peludo", coat: "caramelo", coat2: "creme", tamanho: "pequeno" },
  labrador: { head: "caida", coat: "caramelo", coat2: "creme", tamanho: "grande" },
  "pastor alemao": { head: "caida", coat: "preto", coat2: "cinza", tamanho: "grande" },
  golden: { head: "caida", coat: "caramelo", coat2: "creme", tamanho: "grande" },
  "golden retriever": { head: "caida", coat: "caramelo", coat2: "creme", tamanho: "grande" },
  bulldog: { head: "bulldog", coat: "branco", coat2: "cinza", tamanho: "medio" },
  "bulldog frances": { head: "bulldog", coat: "branco", coat2: "cinza", tamanho: "medio" },
  poodle: { head: "peludo", coat: "branco", coat2: "creme", tamanho: "pequeno" },
  beagle: { head: "caida", coat: "branco", coat2: "caramelo", tamanho: "medio" },
  dachshund: { head: "caida", coat: "caramelo", coat2: "chocolate", tamanho: "pequeno" },
  yorkshire: { head: "peludo", coat: "cinza", coat2: "branco", tamanho: "pequeno" },
  "border collie": { head: "caida", coat: "preto", coat2: "branco", tamanho: "medio" },
  srd: { head: "caida", coat: "caramelo", coat2: "chocolate", tamanho: "medio" },
  "sem raca definida": { head: "caida", coat: "caramelo", coat2: "chocolate", tamanho: "medio" },
  siames: { head: "gato", coat: "cinza", coat2: "branco", tamanho: "medio" },
  persa: { head: "gato", coat: "branco", coat2: "creme", tamanho: "medio" },
  "maine coon": { head: "gato", coat: "cinza", coat2: "branco", tamanho: "grande" },
  angora: { head: "gato", coat: "branco", coat2: "creme", tamanho: "medio" },
  coelho: { head: "caida", coat: "branco", coat2: "creme", tamanho: "pequeno" },
};
const GENERIC: Record<string, BreedPortrait> = {
  cao: { head: "caida", coat: "caramelo", coat2: "chocolate", tamanho: "medio" },
  gato: { head: "gato", coat: "creme", coat2: "branco", tamanho: "medio" },
  outro: { head: "caida", coat: "caramelo", coat2: "chocolate", tamanho: "medio" },
};

export function portraitFor(key: string, species?: string, breed?: string): { head: Head; coat: string; coat2: string; tamanho: "grande" | "pequeno" | "medio" } {
  const b = normBreed(breed ?? "").trim();
  const entry = b ? BREED_PORTRAIT[b] : undefined;
  // Espécie manda: SRD de gato não vira cão, e raça de cão não vira gato.
  if (species === "gato") {
    if (entry?.head === "gato") return entry;
    const h = hashOf(key);
    const [coat, coat2] = COATS[h % COATS.length]!;
    return { head: "gato", coat, coat2, tamanho: "medio" };
  }
  if (entry && entry.head !== "gato") return entry;
  const h = hashOf(key);
  const heads: Head[] = ["caida", "empe", "peludo", "bulldog"];
  const [coat, coat2] = COATS[h % COATS.length]!;
  if (species === "cao" || species === "outro") return { head: heads[(h >>> 3) % heads.length]!, coat, coat2, tamanho: "medio" };
  // Sem espécie nem raça conhecida: genérico do cão, nunca um gato.
  return GENERIC.cao!;
}

const fill2 = (k: string) => DESENHO[k] ?? k;

/** Espécie manda sobre a raça: cão e gato têm o desenho deles; nas outras, coelho pela raça; sem desenho, a pata. */
export function portraitKind(species?: string, breed?: string): "coelho" | "pata" | null {
  if (species === "cao" || species === "gato") return null;
  if (/coelho|lebre|rabbit/i.test(breed ?? "")) return "coelho";
  return species === "outro" ? "pata" : null;
}

export function PetPortrait({ name, id, species, breed, size = 48 }: { name: string; id?: string; species?: string; breed?: string; size?: number }) {
  const kind = portraitKind(species, breed);
  if (kind) {
    const fur = fill2(kind === "coelho" ? "branco" : "creme");
    const ink = DESENHO["traco"] ?? "traco";
    return (
      <svg className="pet-portrait" data-kind={kind} width={size} height={Math.round((size * 56) / 60)} viewBox="0 0 60 56" role="img" aria-label={`Retrato de ${name}`}>
        {kind === "coelho" ? (
          <>
            <path d="M12 56 C12 44 20 38 30 38 C40 38 48 44 48 56 Z" fill={fur} stroke={ink} strokeWidth="1.2" />
            <ellipse cx="22" cy="12" rx="5" ry="13" fill={fur} stroke={ink} strokeWidth="1.2" />
            <ellipse cx="38" cy="12" rx="5" ry="13" fill={fur} stroke={ink} strokeWidth="1.2" />
            <ellipse cx="22" cy="13" rx="2.2" ry="9" fill={DESENHO["rosa"] ?? "rosa"} />
            <ellipse cx="38" cy="13" rx="2.2" ry="9" fill={DESENHO["rosa"] ?? "rosa"} />
            <ellipse cx="30" cy="31" rx="15" ry="13" fill={fur} stroke={ink} strokeWidth="1.2" />
            <circle cx="24" cy="29" r="2" fill={ink} />
            <circle cx="36" cy="29" r="2" fill={ink} />
            <path d="M28 33 H32 L30 35.5 Z" fill={DESENHO["rosa"] ?? "rosa"} />
            <path d="M30 35.5 V37.5 M30 37.5 C28.5 39.5 26.5 39 26 38 M30 37.5 C31.5 39.5 33.5 39 34 38" fill="none" stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
          </>
        ) : (
          <g fill={DESENHO["tinta"] ?? "tinta"}>
            <ellipse cx="30" cy="38" rx="12" ry="9" />
            <ellipse cx="14" cy="26" rx="5" ry="6.5" />
            <ellipse cx="25" cy="15" rx="5" ry="7" />
            <ellipse cx="37" cy="15" rx="5" ry="7" />
            <ellipse cx="47" cy="26" rx="5" ry="6.5" />
          </g>
        )}
      </svg>
    );
  }
  const { head, coat, coat2, tamanho } = portraitFor(id ?? name, species, breed);
  const scale = tamanho === "grande" ? 1.15 : tamanho === "pequeno" ? 0.9 : 1;
  const fill = (k: string) => DESENHO[k] ?? k;
  const dark = coat === "preto" || coat === "chocolate";
  const pale = fill(coat === "branco" ? "creme" : "branco");
  const eyeY = head === "gato" ? 23 : 21;
  const p = (d: string, f: string) => <path d={d} fill={f} />;
  const e = (cx: number, cy: number, rx: number, ry: number, f: string) => <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={f} />;
  const c1 = fill(coat);
  const c2 = fill(coat2);
  return (
    <svg className="pet-portrait" data-tamanho={tamanho} width={Math.round(size * scale)} height={Math.round((size * 56) / 60 * scale)} viewBox="0 0 60 56" role="img" aria-label={`Retrato de ${name}`}>
      {p("M12 56 C12 44 20 38 30 38 C40 38 48 44 48 56 Z", c1)}
      {head === "caida" && (
        <>
          {p("M15 22 C15 10 22 5 30 5 C38 5 45 10 45 22 C45 34 39 43 30 43 C21 43 15 34 15 22 Z", c1)}
          {p("M20 8 C10 6 4 16 5 28 C6 37 14 37 16 31 C18 25 17 17 23 9 Z", c2)}
          {p("M40 8 C50 6 56 16 55 28 C54 37 46 37 44 31 C42 25 43 17 37 9 Z", c2)}
          {p("M20 33 C20 27 25 25 30 25 C35 25 40 27 40 33 C40 39 35 42 30 42 C25 42 20 39 20 33 Z", pale)}
        </>
      )}
      {head === "empe" && (
        <>
          {p("M13 22 L11 1 L28 10 Z", c1)}
          {p("M47 22 L49 1 L32 10 Z", c1)}
          {p("M16 16 L14.5 6 L23 11 Z", fill("rosa"))}
          {p("M44 16 L45.5 6 L37 11 Z", fill("rosa"))}
          {p("M13 20 C15 10 23 7 30 7 C37 7 45 10 47 20 C47 31 38 43 30 43 C22 43 13 31 13 20 Z", c1)}
          {p("M30 12 C32 22 43 22 43 28 C41 36 35 43 30 43 C25 43 19 36 17 28 C17 22 28 22 30 12 Z", c2)}
        </>
      )}
      {head === "peludo" && (
        <>
          {e(12, 24, 9, 13, c2)}
          {e(48, 24, 9, 13, c2)}
          {e(21, 12, 9, 8, c1)}
          {e(39, 12, 9, 8, c1)}
          {e(30, 9, 10, 8, c1)}
          {e(30, 24, 17, 18, c1)}
          {e(23, 34, 8, 8, pale)}
          {e(37, 34, 8, 8, pale)}
          {e(30, 37, 8, 7, pale)}
        </>
      )}
      {head === "gato" && (
        <>
          {p("M12 24 L12 3 L25 11 C28 10 32 10 35 11 L48 3 L48 24 C48 36 40 43 30 43 C20 43 12 36 12 24 Z", c1)}
          {p("M15 14 L15 8 L20.5 12 Z", fill("rosa"))}
          {p("M45 14 L45 8 L39.5 12 Z", fill("rosa"))}
          <path d="M30 11 V17 M25.5 12 V16 M34.5 12 V16" fill="none" stroke={c2} strokeWidth="2.2" strokeLinecap="round" />
          {p("M22 35 C22 30 26 29 30 29 C34 29 38 30 38 35 C38 39 34 41 30 41 C26 41 22 39 22 35 Z", fill("branco"))}
          <path d="M19 33 L8 31 M19 36 L9 38 M41 33 L52 31 M41 36 L51 38" fill="none" stroke={fill("traco")} strokeWidth="1" strokeLinecap="round" />
        </>
      )}
      {head === "bulldog" && (
        <>
          {p("M12 17 L8 4 L25 8 Z", c2)}
          {p("M48 17 L52 4 L35 8 Z", c2)}
          {p("M9 23 C9 12 19 7 30 7 C41 7 51 12 51 23 C53 35 44 44 30 44 C16 44 7 35 9 23 Z", c1)}
          {p("M33 9 C41 9 47 14 47 21 C47 26 41 28 37 26 C32 23 31 14 33 9 Z", c2)}
          {e(22.5, 34, 9.5, 8, pale)}
          {e(37.5, 34, 9.5, 8, pale)}
          {e(30, 31, 8, 6, pale)}
        </>
      )}
      {[22.5, 37.5].map((ox) => (
        <g key={ox}>
          {dark && e(ox, eyeY, 3.1, 3.1, fill("branco"))}
          {e(ox, eyeY, 2.1, 2.1, fill("traco"))}
        </g>
      ))}
      {head === "gato" ? p("M27.5 30.5 H32.5 L30 33.5 Z", fill("rosa")) : p("M25.5 28.5 C25.5 26 34.5 26 34.5 28.5 C34.5 31.5 31.5 33 30 33 C28.5 33 25.5 31.5 25.5 28.5 Z", fill("traco"))}
      <path d="M30 33.5 V35.5 C29 38 26.5 38 25.5 36.5 M30 35.5 C31 38 33.5 38 34.5 36.5" fill="none" stroke={fill("traco")} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M19 45.5 C25 49 35 49 41 45.5" fill="none" stroke={dark ? fill("trama") : fill("tinta")} strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

/** Fecho que prende a etiqueta ao trilho (telas.py, fecho()). Aberto = falta algo (vacina, termo). */
export function Clasp({ open = false, width = 34 }: { open?: boolean; width?: number }) {
  const h = 13;
  const r = h / 2;
  const w = width;
  const curve = `C${w - r + r * 0.55} 0 ${w} ${r - r * 0.55} ${w} ${r} C${w} ${r + r * 0.55} ${w - r + r * 0.55} ${h} ${w - r} ${h}`;
  const back = `C${r - r * 0.55} ${h} 0 ${r + r * 0.55} 0 ${r} C0 ${r - r * 0.55} ${r - r * 0.55} 0 ${r} 0`;
  const loop = `${curve} H${r} ${back}`;
  const paths = open ? [`M${w * 0.66} 0 H${w - r} ${loop}`, `M${r} 0 L${w * 0.55} ${-h * 0.8}`] : [`M${w - r} 0 ${loop} Z`];
  return (
    <svg className={`clasp${open ? " open" : ""}`} width={w} height={h + 12} viewBox={`0 -10 ${w} ${h + 12}`} aria-hidden="true">
      {paths.map((d) => (
        <path key={`b${d}`} d={d} fill="none" stroke="var(--surface)" strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {paths.map((d) => (
        <path key={d} d={d} fill="none" stroke={open ? "var(--sun)" : "var(--ink)"} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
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
      ["M16 50 C3 49 0 33 9 25 C14 22 19 26 15 32 C13 37 18 42 24 46 Z", "mel"],
      ["M62 26 m-15 0 a15 14 0 1 0 30 0 a15 14 0 1 0 -30 0", "caramelo"],
      ["M52 14 C43 16 41 30 47 37 C53 37 57 27 56 18 Z", "chocolate"],
      ["M67 13 C76 11 81 21 78 31 C73 32 69 25 67 13 Z", "caramelo2"],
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

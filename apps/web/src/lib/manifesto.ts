import type { Area } from "./install";

/**
 * Manifest do aplicativo por área (PET-144). No iPhone o app da Tela de Início não enxerga o
 * armazenamento do Safari, então a área (e a creche do tutor) viajam no próprio endereço de
 * abertura (start_url), sem depender de nada guardado.
 */
export function manifestoDaArea(origin: string, area: Area, portalPath = "/portal/", nome?: { name: string; short: string }) {
  const inicio = area === "app" ? "/app/" : portalPath;
  return {
    name: nome?.name ?? "Pet System",
    short_name: nome?.short ?? "Pet System",
    description: "Pet System: a equipe abre o painel e o tutor abre o portal.",
    id: inicio,
    start_url: `${origin}${inicio}`,
    scope: `${origin}/`,
    display: "standalone",
    background_color: "#0b6570",
    theme_color: "#0b6570",
    lang: "pt-BR",
    icons: [
      { src: `${origin}/icons/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${origin}/icons/icon-512.png`, sizes: "512x512", type: "image/png" },
      { src: `${origin}/icons/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/** Endereço de abertura do portal que mantém a creche: `/ctd/portal/` ou `/portal/?loja=ctd`. */
export function portalPath(prefixo: string, lojaParam: string): string {
  if (prefixo) return `/${prefixo}/portal/`;
  return lojaParam ? `/portal/?loja=${encodeURIComponent(lojaParam)}` : "/portal/";
}

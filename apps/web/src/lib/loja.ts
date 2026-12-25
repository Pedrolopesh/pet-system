"use client";

import { isReservedSlug, slugSchema } from "@petsystem/contracts";
import { useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

/** Slug da loja de demonstração: é ela que `/default/...` abre. */
export const DEMO_SLUG = "patas-e-cia";
export const DEFAULT_SLUG = "default";

/** Páginas que o servidor entrega para `/<loja>/<página>/` (a mesma página estática de `/<página>/`). */
const PAGES = ["entrar", "agendar", "portal"] as const;

export type Endereco = {
  /** Loja pedida pelo caminho (minúscula) ou "default"; "" quando o caminho não tem prefixo. */
  prefixo: string;
  /** `/default/...`: visual padrão do Pet System, com a loja de demonstração. */
  padrao: boolean;
  /** O prefixo existe mas não é um endereço de loja possível (formato ruim). */
  invalido: boolean;
};

const SEM_PREFIXO: Endereco = { prefixo: "", padrao: false, invalido: false };

/**
 * Lê a loja do caminho (`/ctd/entrar/`). Só vale quando o primeiro trecho não é uma rota do app e o
 * segundo é uma das páginas com endereço por loja; maiúsculas valem como minúsculas. Isto só escolhe
 * marca e loja de entrada: o acesso aos dados continua vindo da sessão.
 */
export function enderecoDoCaminho(pathname: string): Endereco {
  const [first = "", second = ""] = pathname.split("/").filter(Boolean);
  const loja = first.toLowerCase();
  if (!loja || !(PAGES as readonly string[]).includes(second.toLowerCase())) return SEM_PREFIXO;
  if (loja === DEFAULT_SLUG) return { prefixo: DEFAULT_SLUG, padrao: true, invalido: false };
  if (isReservedSlug(loja)) return SEM_PREFIXO;
  if (!slugSchema.safeParse(loja).success) return { prefixo: loja, padrao: false, invalido: true };
  return { prefixo: loja, padrao: false, invalido: false };
}

export type Loja = Endereco & {
  /** Slug que as chamadas à API usam ("" = nenhuma loja informada). */
  slug: string;
  /** A loja veio do caminho (`/ctd/...`) e não de `?loja=`. */
  doCaminho: boolean;
};

const noopSubscribe = () => () => {};
const pathname = () => window.location.pathname;

function comoLoja(e: Endereco, doParam: string): Loja {
  if (e.prefixo) return { ...e, doCaminho: true, slug: e.invalido ? "" : e.padrao ? DEMO_SLUG : e.prefixo };
  return { ...e, doCaminho: false, slug: doParam };
}

/** Só o caminho (sem `?loja=`): as telas de entrada usam esta, que não exige Suspense no build estático. */
export function useLojaDoCaminho(): Loja {
  return comoLoja(enderecoDoCaminho(useSyncExternalStore(noopSubscribe, pathname, () => "")), "");
}

/** Loja da página atual: pelo caminho (`/ctd/portal/`) ou pelo link antigo (`?loja=ctd`). */
export function useLoja(): Loja {
  const caminho = useSyncExternalStore(noopSubscribe, pathname, () => "");
  const doParam = (useSearchParams()?.get("loja") ?? "").toLowerCase();
  return comoLoja(enderecoDoCaminho(caminho), doParam);
}

/**
 * Link para outra página da mesma loja, mantendo o estilo do endereço atual: quem chegou por
 * `/ctd/portal/` continua em `/ctd/...`; quem chegou por `?loja=` continua nele.
 */
export function lojaLink(loja: Pick<Loja, "doCaminho" | "prefixo" | "slug">, page: string, query = ""): string {
  const extra = query.replace(/^[?&]/, "");
  if (loja.doCaminho) return `/${loja.prefixo}/${page}/${extra ? `?${extra}` : ""}`;
  return `/${page}/?loja=${loja.slug}${extra ? `&${extra}` : ""}`;
}

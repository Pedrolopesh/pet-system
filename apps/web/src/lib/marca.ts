"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Nome e logo da creche da tela aberta (PET-148). O aviso de instalar fica no topo do app, fora do
 * painel e do portal, então quem conhece a creche publica aqui e o aviso lê daqui.
 */
export type Marca = { name: string; logo: string | null };

let atual: Marca | null = null;
const ouvintes = new Set<() => void>();
const publicar = (m: Marca | null) => {
  if (atual?.name === m?.name && atual?.logo === m?.logo) return;
  atual = m;
  ouvintes.forEach((l) => l());
};
const assinar = (l: () => void) => (ouvintes.add(l), () => void ouvintes.delete(l));

export function useMarca(): Marca | null {
  return useSyncExternalStore(assinar, () => atual, () => null);
}

/** Chamado pela moldura da tela que conhece a creche. */
export function usePublicarMarca(name: string | undefined, logo: string | null | undefined): void {
  useEffect(() => {
    if (!name) return;
    publicar({ name, logo: logo ?? null });
    return () => publicar(null);
  }, [name, logo]);
}

/** "CTD - Centro de Treinamento Canino" → "CTD". Sem hífen: o nome inteiro, se for curto, ou a primeira palavra. */
export function nomeCurto(nome: string): string {
  const limpo = nome.trim();
  const antes = limpo.split(/\s[-–—]\s/)[0]?.trim() ?? "";
  if (antes && antes !== limpo) return antes;
  if (limpo.length <= 14) return limpo;
  return limpo.split(/\s+/)[0] ?? limpo;
}

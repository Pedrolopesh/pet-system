import type { Falha, Regra } from "./excecoes";

/**
 * PET-152: mecanismo para dívida de layout que já existia quando a medição entrou. Cada linha seria
 * uma falha real, por rota e elemento, com o motivo. O CI só falha com falha NOVA: o que estiver aqui passa.
 *
 * PET-164: a dívida foi corrigida nas telas e a lista está VAZIA. Ela deve continuar assim: não
 * acrescente linha para esconder defeito de tela nova (exceção de decisão vai em `excecoes.ts`).
 */
export const MOTIVO_DIVIDA = "dívida, card PET-164";

export type FalhaConhecida = {
  /** Rota da tela. Estados abertos ("/app/x (gaveta ...)") entram pela rota base. Sempre uma rota exata: "*" não vale. */
  rota: string;
  regra: Regra;
  /** Trecho do rótulo do elemento (tag, classe ou texto); "*" = qualquer elemento da tela. */
  elemento: string;
  /** Trecho da medida, para a dívida não esconder falha nova do mesmo elemento. */
  medida?: string;
  /** Só nesta largura (px). */
  largura?: number;
  motivo: string;
};

export const FALHAS_CONHECIDAS: FalhaConhecida[] = [];

export function falhaConhecida(lista: FalhaConhecida[], rota: string, largura: number, falha: Falha): boolean {
  return lista.some(
    (c) =>
      c.motivo.trim().length > 0 &&
      (c.rota === rota || rota.startsWith(`${c.rota} (`)) &&
      c.regra === falha.regra &&
      (c.elemento === "*" || falha.elemento.includes(c.elemento)) &&
      (c.medida === undefined || falha.medida.includes(c.medida)) &&
      (c.largura === undefined || c.largura === largura),
  );
}

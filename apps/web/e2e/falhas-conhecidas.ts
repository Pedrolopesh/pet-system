import type { Falha, Regra } from "./excecoes";

/**
 * PET-152: dívida de layout que já existia quando a medição entrou. Cada linha é uma falha real,
 * por rota e elemento, com o motivo. O CI só falha com falha NOVA: o que está aqui passa, mas
 * continua listado até o card PET-164 corrigir a tela e apagar a linha.
 *
 * Diferença para `excecoes.ts`: exceção é decisão (o elemento é assim de propósito); falha
 * conhecida é defeito aceito por um tempo. Não acrescente linha nova aqui para esconder
 * defeito de tela nova.
 */
export const MOTIVO_DIVIDA = "dívida, card PET-164";

export type FalhaConhecida = {
  /** Rota da tela. Estados abertos ("/app/x (gaveta ...)") entram pela rota base. "*" = qualquer tela. */
  rota: string;
  regra: Regra;
  /** Trecho do rótulo do elemento (tag, classe ou texto). */
  elemento: string;
  /** Trecho da medida, quando a mesma classe tem falhas novas que não podem passar junto. */
  medida?: string;
  /** Só nesta largura (px). */
  largura?: number;
  motivo: string;
};

const PUBLICAS = ["/", "/pet-shop", "/creche", "/clinica", "/precos"];

export const FALHAS_CONHECIDAS: FalhaConhecida[] = [
  // Links do menu público (Pet shop, Creche, Clínica, Preços) com menos de 40 px de altura.
  ...PUBLICAS.map((rota): FalhaConhecida => ({ rota, regra: "toque", elemento: "a.link", motivo: MOTIVO_DIVIDA })),
  // Dias do calendário da creche com 38 px de altura.
  { rota: "/app/calendario", regra: "toque", elemento: "button.cal-cell", motivo: MOTIVO_DIVIDA },
  // Botão "Abrir" da lista de clientes com fonte de 0 px (texto escondido para leitor de tela).
  { rota: "/app/clientes", regra: "texto", elemento: "button.btn.quiet.abrir", motivo: MOTIVO_DIVIDA },
  // Caixas de marcar de 13 e 24 px. A rota exata sai do próximo log do CI; até lá vale em qualquer tela.
  { rota: "*", regra: "toque", elemento: "input", medida: "13x13", motivo: MOTIVO_DIVIDA },
  { rota: "*", regra: "toque", elemento: "input", medida: "24x24", motivo: MOTIVO_DIVIDA },
  // Moldura do vídeo da home passando da tela em 320 px.
  { rota: "/", regra: "largura", elemento: "frame", largura: 320, motivo: MOTIVO_DIVIDA },
];

export function falhaConhecida(lista: FalhaConhecida[], rota: string, largura: number, falha: Falha): boolean {
  return lista.some(
    (c) =>
      c.motivo.trim().length > 0 &&
      (c.rota === "*" || c.rota === rota || rota.startsWith(`${c.rota} (`)) &&
      c.regra === falha.regra &&
      falha.elemento.includes(c.elemento) &&
      (c.medida === undefined || falha.medida.includes(c.medida)) &&
      (c.largura === undefined || c.largura === largura),
  );
}

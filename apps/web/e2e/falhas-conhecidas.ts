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
  /** Trecho do rótulo do elemento (tag, classe ou texto); "*" = qualquer elemento da tela. */
  elemento: string;
  /** Trecho da medida, para a dívida não esconder falha nova do mesmo elemento. */
  medida?: string;
  /** Só nesta largura (px). */
  largura?: number;
  motivo: string;
};

/** Telas com o menu e o rodapé do site (páginas de venda e de preços). */
const PUBLICAS = ["/", "/pet-shop", "/creche", "/clinica", "/precos"];
const LINKS_PUBLICOS = ['a "Pet shop"', 'a "Creche"', 'a "Clínica"', 'a "Preços"', 'a "Pedro Lopes"', 'a "código no GitHub"'];

const toque = (rota: string, elemento: string, medida?: string): FalhaConhecida => ({
  rota,
  regra: "toque",
  elemento,
  ...(medida ? { medida } : {}),
  motivo: MOTIVO_DIVIDA,
});

export const FALHAS_CONHECIDAS: FalhaConhecida[] = [
  // Links do menu e do rodapé do site público, com cerca de 21 px de altura.
  ...PUBLICAS.flatMap((rota) => LINKS_PUBLICOS.map((elemento) => toque(rota, elemento))),
  // Logo "PetSystem" do topo das telas do tutor e de entrada, com 30 px de altura. A rota exata sai
  // do log do CI; até lá vale em qualquer tela, só para este rótulo e esta altura.
  toque("*", 'a "PetSystem"', "x30px"),
  // Mesmo logo, com o rótulo "Pet System" (110x30 px), em /agendar, /app, /entrar, /inicio e /portal.
  toque("*", 'a "Pet System"', "x30px"),
  // Botão "Corrigir data" do termo, no quadro de /app e /app/hoje (26 px de largura).
  toque("*", 'button.btn.ghost.sm.quadro-termo-abrir "Corrigir data"'),
  // Migalhas de pão da ficha do pet e da ficha clínica, com 21 a 24 px de altura.
  toque("/app/clientes/ficha", 'a "Pets e tutores"'),
  toque("/app/clinica/pet", 'a "Pets e tutores"'),
  toque("/app/clinica/pet", 'a.crumb "Clínica"'),
  // Dias do calendário da creche com 38 px de altura.
  toque("/app/calendario", "button.cal-cell"),
  // Botão "Abrir" da lista de clientes no celular, com a fonte em 0 px (texto escondido).
  { rota: "/app/clientes", regra: "texto", elemento: 'a.btn.ghost.cr-open "Abrir"', motivo: MOTIVO_DIVIDA },
  // Caixas de marcar de 13 e 24 px. A rota exata sai do log do CI.
  toque("*", "input", "13x13"),
  toque("*", "input", "24x24"),
  // Ficha clínica a 430 px: três botões de ação passam da tela (até 446 px) e a página fica mais larga.
  { rota: "/app/clinica/pet", regra: "largura", elemento: "*", medida: "446px", largura: 430, motivo: MOTIVO_DIVIDA },
  // Página inicial a 320 px: a moldura do mock passa da tela (vai de 16px a 324px).
  { rota: "/", regra: "largura", elemento: "div.frame", medida: "324px", largura: 320, motivo: MOTIVO_DIVIDA },
  // Receita a 320 px: a folha de impressão tem largura fixa e passa da tela (até 375 px).
  { rota: "/app/clinica/receita", regra: "largura", elemento: "*", medida: "375px", largura: 320, motivo: MOTIVO_DIVIDA },
  { rota: "/app/clinica/receita", regra: "largura", elemento: "*", medida: "354px", largura: 320, motivo: MOTIVO_DIVIDA },
  { rota: "/app/clinica/receita", regra: "largura", elemento: "*", medida: "324px", largura: 320, motivo: MOTIVO_DIVIDA },
];

export function falhaConhecida(lista: FalhaConhecida[], rota: string, largura: number, falha: Falha): boolean {
  return lista.some(
    (c) =>
      c.motivo.trim().length > 0 &&
      (c.rota === "*" || c.rota === rota || rota.startsWith(`${c.rota} (`)) &&
      c.regra === falha.regra &&
      (c.elemento === "*" || falha.elemento.includes(c.elemento)) &&
      (c.medida === undefined || falha.medida.includes(c.medida)) &&
      (c.largura === undefined || c.largura === largura),
  );
}

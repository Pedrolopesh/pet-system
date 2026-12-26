/**
 * PET-152: exceções da medição, uma por linha, com o motivo. Só entra aqui o que é
 * proposital (área de rolagem, selo, ícone). Sem motivo, a exceção não vale.
 */
export type Regra = "largura" | "texto" | "campo" | "toque";

export type Excecao = {
  /** Rota da tela (sem barra final, como em `rotas.ts`). */
  rota: string;
  /** Trecho do rótulo do elemento (tag, classe ou texto) que pode falhar; "*" vale para a tela toda. */
  seletor: string;
  regra: Regra;
  motivo: string;
};

export type Falha = { regra: Regra; elemento: string; medida: string };

export const EXCECOES: Excecao[] = [];

export function excecaoVale(lista: Excecao[], rota: string, falha: Falha): boolean {
  return lista.some(
    (e) =>
      e.motivo.trim().length > 0 &&
      e.rota === rota &&
      e.regra === falha.regra &&
      (e.seletor === "*" || falha.elemento.includes(e.seletor)),
  );
}

/** Mensagem do erro: rota, largura, elemento e medida, uma falha por linha. */
export function descreverFalhas(rota: string, largura: number, falhas: Falha[]): string {
  return [`${rota} em ${largura}px:`, ...falhas.map((f) => `- ${f.regra}: ${f.elemento} (${f.medida})`)].join("\n");
}

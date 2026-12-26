/**
 * PET-152: exceções da medição, uma por linha, com o motivo. Só entra aqui o que é
 * proposital (área de rolagem, selo, ícone). Sem motivo, a exceção não vale.
 */
export type Excecao = {
  /** Rota da tela (sem barra final, como em `rotas.ts`). */
  rota: string;
  /** Seletor do elemento que pode falhar. */
  seletor: string;
  /** O que a medição pode ignorar: "largura" | "texto" | "campo" | "toque". */
  regra: "largura" | "texto" | "campo" | "toque";
  motivo: string;
};

export const EXCECOES: Excecao[] = [];

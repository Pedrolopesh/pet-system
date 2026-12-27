import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

/**
 * PET-152: resumo curto e completo das falhas, impresso no fim do log do CI. O log do Playwright
 * repete a mesma falha em cada largura e o resumo automático do CI corta a lista; aqui cada
 * (tela, regra, elemento) sai uma vez só, com as larguras onde aconteceu e uma medida de exemplo.
 */
type Grupo = { tela: string; regra: string; elemento: string; larguras: Set<number>; medida: string };

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
const CABECALHO = /^(.+) em (\d+)px/;
const ACHADO = /^- (largura|texto|campo|toque): (.+) \((.+)\)$/;

export function agrupar(mensagens: string[]): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const bruta of mensagens) {
    const linhas = bruta.replace(ANSI, "").split("\n").map((l) => l.trim());
    const cabecalho = linhas.map((l) => CABECALHO.exec(l)).find(Boolean);
    if (!cabecalho) continue;
    const tela = cabecalho[1]!.replace(/^Error: /, "");
    const largura = Number(cabecalho[2]);
    for (const linha of linhas) {
      const a = ACHADO.exec(linha);
      if (!a) continue;
      const chave = `${tela}|${a[1]}|${a[2]}`;
      const g = grupos.get(chave) ?? { tela, regra: a[1]!, elemento: a[2]!, larguras: new Set<number>(), medida: a[3]! };
      g.larguras.add(largura);
      grupos.set(chave, g);
    }
  }
  return [...grupos.values()].sort((x, y) => x.tela.localeCompare(y.tela) || x.regra.localeCompare(y.regra) || x.elemento.localeCompare(y.elemento));
}

export function formatar(grupos: Grupo[]): string {
  if (grupos.length === 0) return "";
  const linhas = grupos.map((g) => `${g.tela} | ${g.regra} | ${g.elemento} | ${[...g.larguras].sort((a, b) => a - b).join(",")}px | ${g.medida}`);
  return ["", `RESUMO DAS FALHAS DE LAYOUT (${grupos.length} distintas)`, ...linhas, ""].join("\n");
}

export default class ResumoReporter implements Reporter {
  private mensagens: string[] = [];
  private telasDeErro: string[] = [];

  onTestEnd(_teste: TestCase, resultado: TestResult): void {
    if (resultado.status !== "failed" && resultado.status !== "timedOut") return;
    const mensagem = resultado.error?.message ?? "";
    if (mensagem.includes("tela de erro do Next")) this.telasDeErro.push(mensagem.replace(ANSI, "").split("\n")[0] ?? "");
    else this.mensagens.push(mensagem);
  }

  onEnd(_resultado: FullResult): void {
    const saida = formatar(agrupar(this.mensagens));
    if (saida) console.log(saida);
    if (this.telasDeErro.length) console.log(["TELAS QUE QUEBRARAM", ...this.telasDeErro, ""].join("\n"));
  }
}

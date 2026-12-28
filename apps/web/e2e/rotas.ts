import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * PET-152: a lista de telas nasce das pastas com `page.tsx` em `src/app`, para tela nova
 * entrar sozinha. As três fichas e as telas por loja precisam de parâmetro para mostrar
 * conteúdo de verdade (sem ele ficam no estado vazio, que também é medido).
 */
export function descobrirRotas(raizApp: string): { rota: string; url: string }[] {
  const achadas: { rota: string; url: string }[] = [];
  const anda = (dir: string, url: string) => {
    for (const nome of readdirSync(dir).sort()) {
      const caminho = join(dir, nome);
      if (statSync(caminho).isDirectory()) anda(caminho, `${url}/${nome}`);
      else if (nome === "page.tsx") achadas.push({ rota: url === "" ? "/" : url, url: url === "" ? "/" : url });
    }
  };
  anda(raizApp, "");
  return achadas.sort((a, b) => a.rota.localeCompare(b.rota));
}

const COM_PARAMETRO: Record<string, string> = {
  "/app/clientes/ficha": "/app/clientes/ficha/?id=00000000-0000-4000-8000-000000000021",
  "/app/clinica/pet": "/app/clinica/pet/?id=00000000-0000-4000-8000-000000000021",
  "/app/clinica/receita": "/app/clinica/receita/?id=00000000-0000-4000-8000-000000000052",
  "/agendar": "/agendar/?loja=ctd-centro-de-treinamento-canino",
  "/portal": "/portal/?loja=ctd-centro-de-treinamento-canino",
  "/portal/reservas": "/portal/reservas/?loja=ctd-centro-de-treinamento-canino",
  "/entrar": "/entrar/?loja=ctd-centro-de-treinamento-canino",
};

export function urlDaRota(rota: string): string {
  return COM_PARAMETRO[rota] ?? (rota === "/" ? "/" : `${rota}/`);
}

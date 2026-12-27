import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * PET-152: a medição de layout roda só no CI. As sessões dos agentes são isoladas e barram o
 * Chromium (seccomp), então fora do CI ela é pulada com aviso. No CI ela é obrigatória: se o
 * navegador não abrir, o teste falha, e nunca passa em silêncio.
 * `PET_LAYOUT=1` força a execução numa máquina que abre o navegador.
 */
export function decidir(env) {
  if (env.CI) return { rodar: true, motivo: "CI" };
  if (env.PET_LAYOUT === "1") return { rodar: true, motivo: "PET_LAYOUT=1" };
  return {
    rodar: false,
    motivo: "fora do CI: medição de layout PULADA (ela roda só no CI; use PET_LAYOUT=1 numa máquina com navegador)",
  };
}

function principal() {
  const decisao = decidir(process.env);
  if (!decisao.rodar) {
    console.warn(`⚠ ${decisao.motivo}`);
    return 0;
  }
  console.log(`medição de layout: rodando (${decisao.motivo})`);
  const r = spawnSync("pnpm", ["exec", "playwright", "test"], { stdio: "inherit", env: process.env });
  return r.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(principal());

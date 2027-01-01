import { expect, test, type Page } from "@playwright/test";
import { auth as authTeste, responderApi } from "./fixtures";

/**
 * PET-223: "Entrar na creche de demonstração" leva a /app/ com o Hoje e a pessoa continua logada
 * depois de recarregar. A API aqui é um duplo que se comporta como a real nos pontos que importam:
 * o token de acesso só vale se foi ela quem emitiu, e o de renovação é de uso único (reusar derruba a sessão).
 */
async function apiComSessaoReal(page: Page) {
  let n = 0;
  const acessos = new Set<string>();
  const renovacoes = new Map<string, boolean>(); // token -> já usado?
  const estado = { reusos: 0, revogada: false };
  const emitir = () => {
    n += 1;
    acessos.add(`acesso-${n}`);
    renovacoes.set(`renova-${n}`, false);
    return { accessToken: `acesso-${n}`, refreshToken: `renova-${n}`, expiresIn: 900 };
  };
  await page.context().route("**/v1/**", async (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace(/^\/v1/, "");
    const json = (status: number, corpo: unknown) =>
      rota.fulfill({ status, contentType: "application/json", body: JSON.stringify(corpo) });
    if (caminho === "/auth/demo") return json(200, { ...authTeste, ...emitir() });
    if (caminho === "/auth/refresh") {
      const { refreshToken } = JSON.parse(rota.request().postData() ?? "{}") as { refreshToken?: string };
      if (!refreshToken || !renovacoes.has(refreshToken) || estado.revogada)
        return json(401, { code: "UNAUTHORIZED", message: "Sessão inválida." });
      if (renovacoes.get(refreshToken)) {
        estado.reusos += 1;
        estado.revogada = true;
        acessos.clear();
        return json(401, { code: "UNAUTHORIZED", message: "Sessão encerrada." });
      }
      renovacoes.set(refreshToken, true);
      return json(200, { ...authTeste, ...emitir() });
    }
    // Rotas públicas (entrada por endereço da creche, por exemplo) não pedem sessão, como na API real.
    if (caminho.startsWith("/public/") || caminho === "/auth/logout") return responderApi(rota);
    const bearer =rota.request().headers()["authorization"]?.replace("Bearer ", "");
    if (!bearer || !acessos.has(bearer)) return json(401, { code: "UNAUTHORIZED", message: "Sem sessão." });
    return responderApi(rota);
  });
  return estado;
}

const hoje = (p: Page) => p.getByRole("heading", { name: "Próximos 7 dias" });

test("a demo abre o Painel da creche em /app/ e a sessão sobrevive ao recarregar", async ({ page }) => {
  const estado = await apiComSessaoReal(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entrar/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Entrar na creche de demonstração" }).click();
  await expect(page).toHaveURL(/\/app\//, { timeout: 5_000 });
  await expect(hoje(page)).toBeVisible({ timeout: 5_000 });

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/app\//);
  await expect(hoje(page)).toBeVisible();

  // Abrir /app/ direto, numa aba nova do mesmo navegador, também não volta para o login.
  const outra = await page.context().newPage();
  await outra.goto("/app/", { waitUntil: "domcontentloaded" });
  await expect(outra).toHaveURL(/\/app\//);
  await expect(hoje(outra)).toBeVisible();
  expect(estado.reusos).toBe(0);
});

import { expect, test, type Page } from "@playwright/test";
import { auth as authTeste, responderApi } from "./fixtures";

/**
 * PET-240: teste de fumaça de "Entrar na creche de demonstração". Roda contra o `out/` servido com os
 * cabeçalhos do nginx de produção (porta 8098 do e2e/serve.mjs, lidos de apps/infra/nginx/petsystem-web.conf.inc),
 * e não no `next dev`. Só a API é simulada. O botão nunca pode ficar mudo: ou abre /app/ ou mostra um erro.
 */
test.use({ baseURL: "http://127.0.0.1:8098" });

const BOTAO = "Entrar na creche de demonstração";

/** Registra o que o navegador reclama: erros de script no console, exceções da página e bloqueios de CSP. */
function vigiar(page: Page) {
  const erros: string[] = [];
  const csp: string[] = [];
  page.on("console", (m) => {
    const t = m.text();
    if (/content security policy|violates the following/i.test(t)) csp.push(t);
    else if (m.type() === "error" && !/Failed to load resource/i.test(t)) erros.push(t);
  });
  page.on("pageerror", (e) => erros.push(e.message));
  return { erros, csp };
}

async function simularApi(page: Page, demo: "ok" | "mudo") {
  await page.context().route("**/v1/**", async (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace(/^\/v1/, "");
    if (caminho === "/auth/demo") {
      if (demo === "mudo") return; // nunca responde: só o tempo-limite de 15 s tira a tela do lugar
      return rota.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...authTeste, accessToken: "acesso-1", refreshToken: "renova-1", expiresIn: 900 }), // scan-allow: tokens falsos do teste
      });
    }
    return responderApi(rota);
  });
}

test("a página /entrar/ abre sem erro de script nem bloqueio de CSP e os arquivos _next carregam", async ({ page }) => {
  const { erros, csp } = vigiar(page);
  const falhas: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/_next/") && !r.ok()) falhas.push(`${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (r) => falhas.push(`falhou ${r.url()}`));
  await simularApi(page, "ok");
  await page.goto("/entrar/", { waitUntil: "load" });
  const botao = page.getByRole("button", { name: BOTAO });
  await expect(botao).toBeVisible();
  // Hidratou de verdade: um clique muda a tela (sem hidratação o botão não reage).
  await page.waitForLoadState("networkidle");
  expect(falhas).toEqual([]);
  expect(erros).toEqual([]);
  expect(csp).toEqual([]);
});

for (const n of [1, 2, 3]) {
  test(`clicar em "${BOTAO}" abre /app/ em até 10 s (execução ${n} de 3)`, async ({ page }) => {
    const { erros, csp } = vigiar(page);
    await simularApi(page, "ok");
    await page.goto("/entrar/", { waitUntil: "load" });
    const inicio = Date.now();
    await page.getByRole("button", { name: BOTAO }).click();
    await expect(page).toHaveURL(/\/app\//, { timeout: 10_000 });
    expect(Date.now() - inicio).toBeLessThan(10_000);
    expect(erros).toEqual([]);
    expect(csp).toEqual([]);
  });
}

test("com a API sem responder, o botão mostra 'Abrindo a demonstração...' e em até 16 s aparece o erro e o botão volta", async ({
  page,
}) => {
  await simularApi(page, "mudo");
  await page.goto("/entrar/", { waitUntil: "load" });
  await page.getByRole("button", { name: BOTAO }).click();
  await expect(page.getByRole("button", { name: "Abrindo a demonstração..." })).toBeVisible({ timeout: 2_000 });
  await expect(page.getByText(/demorou demais/i)).toBeVisible({ timeout: 16_000 });
  await expect(page.getByRole("button", { name: BOTAO })).toBeEnabled();
  await expect(page).toHaveURL(/\/entrar\//);
});

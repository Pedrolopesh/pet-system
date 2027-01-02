import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { auth as authCtd, NOME_CRECHE, responderApi } from "./fixtures";

/**
 * PET-271 · Sair da demo (Patas & Cia) e entrar como dono da CTD na mesma aba: o topo mostra só a
 * CTD (nome e iniciais) e nada da loja anterior nem o logo da CTD.
 */
const authDemo = { ...authCtd, shop: { ...authCtd.shop, name: "Patas & Cia", slug: "patas-e-cia", isDemo: true } };

async function apiDaTroca(page: Page) {
  let atual: typeof authCtd | null = null;
  await page.route("**/v1/**", async (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace(/^\/v1/, "");
    const json = (corpo: unknown, status = 200) =>
      rota.fulfill({ status, contentType: "application/json", body: JSON.stringify(corpo) });
    if (caminho === "/auth/demo") return json((atual = authDemo));
    if (caminho === "/auth/login") return json((atual = authCtd));
    if (caminho === "/auth/refresh") return atual ? json(atual) : json({ code: "UNAUTHORIZED", message: "Sem sessão." }, 401);
    if (caminho === "/auth/me") return atual ? json({ user: atual.user, shop: atual.shop }) : json({ code: "UNAUTHORIZED", message: "Sem sessão." }, 401);
    if (caminho === "/auth/logout") {
      atual = null;
      return rota.fulfill({ status: 204 });
    }
    return responderApi(rota);
  });
}

for (const largura of [390, 1440]) {
  test(`PET-271: depois da troca de loja o topo mostra só a CTD em ${largura} px`, async ({ page }) => {
    await apiDaTroca(page);
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto("/entrar/", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Entrar na creche de demonstração" }).click();
    await expect(page).toHaveURL(/\/app\//, { timeout: 5_000 });
    await expect(page.locator(".topbar .brand-text strong")).toHaveText("Patas & Cia");

    await page.getByRole("button", { name: "Sair" }).click();
    // O app leva a "/" depois do logout; só então abrimos a entrada, senão a navegação é abortada.
    await expect(page).not.toHaveURL(/\/app\//, { timeout: 5_000 });
    await page.waitForLoadState("networkidle");
    await page.goto("/entrar/", { waitUntil: "domcontentloaded" });
    await page.getByLabel("E-mail").fill("dono-a@qa.test");
    await page.getByLabel("Senha").fill("senha-de-teste-123");
    await page.getByRole("button", { name: "Entrar", exact: true }).last().click();
    await expect(page).toHaveURL(/\/app\//, { timeout: 5_000 });
    await page.waitForLoadState("networkidle");

    await expect(page.locator(".topbar .brand-text strong")).toHaveText(NOME_CRECHE);
    await expect(page.locator("span.creche-mark").first()).toHaveText("CC");
    const html = await page.content();
    expect(html).not.toContain("Patas");
    expect(html).not.toContain("ctd-logo.png");
    const aviso = page.getByRole("dialog");
    if (await aviso.count()) expect(await aviso.first().innerText()).not.toContain("Patas");
  });
}

import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { NOME_CRECHE, responderApi } from "./fixtures";

/**
 * PET-271 · A entrada da loja (/ctd/entrar/), sem logo próprio, mostra as iniciais nas duas marcas
 * (lado escuro e topo do celular), nunca o logo da CTD. O servidor de teste é estático; como o nginx
 * de produção, devolve a página de /entrar/ para o endereço por loja.
 */
for (const largura of [390, 1440]) {
  test(`PET-271: /ctd/entrar/ sem logo mostra as iniciais em ${largura} px`, async ({ page }) => {
    await page.route("**/v1/**", responderApi);
    await page.route("**/ctd/entrar/", (rota) =>
      rota.fulfill({ path: join(process.cwd(), "out", "entrar", "index.html"), contentType: "text/html; charset=utf-8" }),
    );
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto("/ctd/entrar/", { waitUntil: "domcontentloaded" });
    const marcas = page.locator(".auth-marca");
    await expect(marcas).toHaveCount(2);
    for (const marca of await marcas.all()) {
      await expect(marca.locator(".auth-marca-mark")).toHaveText("CC");
      await expect(marca.locator("img")).toHaveCount(0);
      await expect(marca.locator("strong")).toHaveText(NOME_CRECHE);
    }
    const html = await page.content();
    expect(html).not.toContain("ctd-logo.png");
    expect(html).not.toContain("Patas");
  });
}

import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { auth as authCtd, NOME_CRECHE, responderApi, SLUG } from "./fixtures";

/**
 * PET-284 · Em /ctd/entrar/ com a sessão da demo (Patas & Cia) aberta, a marca da creche continua
 * na tela e na árvore de acessibilidade: iniciais e nome (ou o logo da loja), sem redirecionar
 * para /app/. O nome também aparece no h1 do aviso, por isso o teste olha dentro de .auth-marca.
 */
const LOGO = "https://arquivos.exemplo.test/logo-ctd-284.png";
const authDemo = { ...authCtd, shop: { ...authCtd.shop, name: "Patas & Cia", slug: "patas-e-cia", isDemo: true } };
const entrada = (logoUrl: string | null) => ({
  name: NOME_CRECHE,
  slug: SLUG,
  businessTypes: ["creche"],
  logoUrl,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
});

async function abrir(page: Page, largura: number, logoUrl: string | null) {
  await page.route(LOGO, (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"),
    }),
  );
  // Sessão da demo aberta: o refresh fica no localStorage e o app o troca por uma sessão em /auth/refresh.
  await page.addInitScript((token) => window.localStorage.setItem("petsystem.refresh", token), authDemo.refreshToken);
  await page.route("**/v1/**", async (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace(/^\/v1/, "");
    const json = (corpo: unknown) => rota.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(corpo) });
    if (caminho === "/auth/refresh") return json(authDemo);
    if (caminho === "/auth/me") return json({ user: authDemo.user, shop: authDemo.shop });
    if (caminho.endsWith("/entrada")) return json(entrada(logoUrl));
    return responderApi(rota);
  });
  await page.route("**/ctd/entrar/", (rota) =>
    rota.fulfill({ path: join(process.cwd(), "out", "entrar", "index.html"), contentType: "text/html; charset=utf-8" }),
  );
  await page.setViewportSize({ width: largura, height: 900 });
  await page.goto("/ctd/entrar/", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Este navegador está com outra conta aberta")).toBeVisible();
  await page.waitForTimeout(500);
  expect(new URL(page.url()).pathname).toBe("/ctd/entrar/");
}

for (const largura of [390, 1440]) {
  test(`PET-284: sem logo, a marca mostra CC e o nome com a sessão da demo em ${largura} px`, async ({ page }) => {
    await abrir(page, largura, null);
    await expect(page.getByRole("heading", { level: 1, name: NOME_CRECHE })).toBeVisible();
    const marcas = page.locator(".auth-marca");
    await expect(marcas).toHaveCount(2);
    for (const marca of await marcas.all()) {
      await expect(marca.locator(".auth-marca-mark")).toHaveText("CC");
      await expect(marca.locator("img")).toHaveCount(0);
      await expect(marca.locator("strong")).toHaveText(NOME_CRECHE);
    }
    const visivel = page.locator(".auth-marca:visible");
    await expect(visivel).toHaveCount(1);
    await expect(visivel.locator(".auth-marca-mark")).toBeVisible();
    await expect(visivel.locator("strong")).toBeVisible();
    const marcaArvore = await visivel.ariaSnapshot();
    expect(marcaArvore).toContain("CC");
    expect(marcaArvore).toContain(NOME_CRECHE);
    expect(await page.locator("main.auth").ariaSnapshot()).not.toContain("Retrato de");
    expect(await page.content()).not.toContain("ctd-logo.png");
    await expect(page.locator(".auth-pets")).toHaveAttribute("aria-hidden", "true");
  });

  test(`PET-284: com logoUrl, cada marca mostra 1 img da loja com a sessão da demo em ${largura} px`, async ({ page }) => {
    await abrir(page, largura, LOGO);
    const marcas = page.locator(".auth-marca");
    await expect(marcas).toHaveCount(2);
    for (const marca of await marcas.all()) {
      await expect(marca.locator("img")).toHaveCount(1);
      await expect(marca.locator("img")).toHaveAttribute("src", LOGO);
      await expect(marca.locator("strong")).toHaveText(NOME_CRECHE);
    }
    expect(await page.content()).not.toContain("ctd-logo.png");
  });
}

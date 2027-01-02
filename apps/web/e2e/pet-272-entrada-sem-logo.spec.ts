import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { NOME_CRECHE, responderApi, SLUG } from "./fixtures";

/**
 * PET-272 · A entrada da loja (/ctd/entrar/) mostra a marca certa: iniciais e nome sem logo próprio,
 * o logo da loja com logoUrl, e cai no shop público quando a leitura de entrada dá 404.
 * Nenhuma variação usa /img/ctd-logo.png.
 */
const LOGO = "https://arquivos.exemplo.test/logo-ctd.png";

/** Formato real de PublicShopEntry. */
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

async function abrir(page: Page, largura: number, logoUrl: string | null, entradaExiste = true) {
  // O endereço do logo não existe de verdade: sem responder, a imagem falha e a marca volta às iniciais.
  await page.route(LOGO, (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"),
    }),
  );
  await page.route("**/v1/**", responderApi);
  await page.route("**/v1/public/shops/**", (rota) => {
    const ehEntrada = rota.request().url().endsWith("/entrada");
    if (ehEntrada && !entradaExiste) {
      return rota.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: "Não encontrado" }) });
    }
    // O shop público tem os mesmos campos de marca, mais os do agendamento.
    return rota.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ehEntrada ? entrada(logoUrl) : { ...entrada(logoUrl), services: [] }) });
  });
  await page.route("**/ctd/entrar/", (rota) =>
    rota.fulfill({ path: join(process.cwd(), "out", "entrar", "index.html"), contentType: "text/html; charset=utf-8" }),
  );
  await page.setViewportSize({ width: largura, height: 900 });
  await page.goto("/ctd/entrar/", { waitUntil: "domcontentloaded" });
}

async function confereIniciais(page: Page) {
  const marcas = page.locator(".auth-marca");
  await expect(marcas).toHaveCount(2);
  for (const marca of await marcas.all()) {
    await expect(marca.locator(".auth-marca-mark")).toHaveText("CC");
    await expect(marca.locator("img")).toHaveCount(0);
    await expect(marca.locator("strong")).toHaveText(NOME_CRECHE);
  }
  expect(await page.content()).not.toContain("ctd-logo.png");
  // Pela árvore de acessibilidade: iniciais e nome visíveis, sem os retratos da coluna lateral.
  await expect(page.getByText("CC", { exact: true }).locator("visible=true")).toHaveCount(1);
  await expect(page.getByText(NOME_CRECHE, { exact: true }).locator("visible=true")).toHaveCount(1);
  expect(await page.locator("main.auth").ariaSnapshot()).not.toContain("Retrato de");
}

for (const largura of [390, 1440]) {
  test(`PET-272: logoUrl null mostra as iniciais em ${largura} px`, async ({ page }) => {
    await abrir(page, largura, null);
    await confereIniciais(page);
  });

  test(`PET-272: logoUrl preenchido mostra 1 img por marca em ${largura} px`, async ({ page }) => {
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

  test(`PET-272: entrada 404 cai no shop público em ${largura} px`, async ({ page }) => {
    await abrir(page, largura, null, false);
    await confereIniciais(page);
  });
}

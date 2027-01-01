import { expect, test, type Page } from "@playwright/test";
import { NOME_CRECHE, responderApi, SLUG } from "./fixtures";
import { urlDaRota } from "./rotas";

/**
 * PET-269 · O topo do painel mostra o mesmo nome e as mesmas iniciais no celular (390 px) e no
 * computador (1440 px), na mesma sessão, e nunca o logo nem o nome de outra creche.
 */
async function topo(page: Page, largura: number) {
  await page.setViewportSize({ width: largura, height: 900 });
  await page.goto(urlDaRota("/app/hoje"), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  const nome = page.locator(".topbar .brand-text strong");
  await expect(nome).toHaveCount(1);
  return {
    nome: (await nome.textContent())?.trim(),
    sigla: (await page.locator("span.creche-mark").first().textContent())?.trim(),
    logos: await page.locator(".topbar img.creche-mark").count(),
    html: await page.locator(".topbar").innerHTML(),
  };
}

test("PET-269: mesma sessão, mesmo nome e mesmas iniciais em 390 e em 1440 px", async ({ page }) => {
  await page.addInitScript((slug) => {
    window.localStorage.setItem("petsystem.refresh", "refresh-teste");
    window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
  }, SLUG);
  await page.route("**/v1/**", responderApi);

  const celular = await topo(page, 390);
  const computador = await topo(page, 1440);

  expect(celular.nome).toBe(NOME_CRECHE);
  expect(computador.nome).toBe(celular.nome);
  expect(celular.sigla).toBe("CC");
  expect(computador.sigla).toBe(celular.sigla);
  for (const t of [celular, computador]) {
    expect(t.logos).toBe(0);
    expect(t.html).not.toContain("ctd-logo.png");
    expect(t.html).not.toContain("Patas");
  }
});

test("PET-269: em 390 px, Cadastrar pet abre como modal (imagem para o PR)", async ({ page }, info) => {
  await page.addInitScript((slug) => {
    window.localStorage.setItem("petsystem.refresh", "refresh-teste");
    window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
  }, SLUG);
  await page.route("**/v1/**", responderApi);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(urlDaRota("/app/clientes"), { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Novo pet" }).click();
  const modal = page.getByRole("dialog", { name: "Cadastrar pet" });
  await expect(modal).toBeVisible();
  const caixa = await modal.boundingBox();
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath("cadastrar-pet-390.png") });

  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
});

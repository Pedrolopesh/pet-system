import { expect, test } from "@playwright/test";
import { responderApi, SLUG } from "./fixtures";

/** PET-178: em Reservas > Fechar um dia, o clique sem data avisa "Escolha o dia" e não chama a API. */
test("Fechar um dia sem data avisa, foca o campo e não chama a API", async ({ page }) => {
  await page.addInitScript((slug) => {
    window.localStorage.setItem("petsystem.refresh", "refresh-teste");
    window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
  }, SLUG);
  const criacoes: string[] = [];
  await page.route("**/v1/**", (rota) => {
    const req = rota.request();
    if (req.method() === "POST" && new URL(req.url()).pathname.endsWith("/vagas/dia/fechar")) criacoes.push(req.url());
    return responderApi(rota);
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/app/reservas/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  // PET-210: cada aba mostra uma seção por vez; "Fechar um dia" fica na aba Vagas por dia.
  await page.getByRole("tab", { name: "Vagas por dia" }).click();
  await page.getByRole("button", { name: /Fechar um dia/ }).first().click();
  const botao = page.getByRole("button", { name: "Fechar o dia" });
  await expect(botao).toBeEnabled();
  await botao.click();
  await expect(page.getByText("Escolha o dia")).toBeVisible();
  // A aba Vagas por dia tem outros campos "Dia": o campo certo é o da gaveta Fechar um dia.
  const campo = page.getByRole("dialog", { name: "Fechar um dia" }).getByLabel(/^Dia/);
  await expect(campo).toHaveAttribute("aria-invalid", "true");
  await expect(campo).toBeFocused();
  expect(criacoes).toHaveLength(0);
});

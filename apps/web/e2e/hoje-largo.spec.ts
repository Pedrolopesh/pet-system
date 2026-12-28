import { expect, test } from "@playwright/test";
import { responderApi, SLUG } from "./fixtures";

/** PET-166: o quadro de Hoje no computador, nas três larguras do aceite, sem nada sobre nada. */
for (const largura of [1280, 1440, 1920]) {
  test(`/app em ${largura}px: busca, setas e data separadas; colunas sem sobra`, async ({ page }) => {
    await page.addInitScript((slug) => {
      window.localStorage.setItem("petsystem.refresh", "refresh-teste");
      window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
    }, SLUG);
    await page.route("**/v1/**", responderApi);
    await page.setViewportSize({ width: largura, height: 827 });
    await page.goto("/app/", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("quadro")).toBeVisible();

    const r = await page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      const cruza = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const topo = [".quadro-topo .cr-search", ".quadro-seta-ant", ".quadro-seta-prox", ".quadro-titulo", ".quadro-visao", ".quadro-diario"].map((s) => ({
        s,
        r: box(document.querySelector(s)!),
      }));
      const cruzamentos: string[] = [];
      for (let i = 0; i < topo.length; i++) for (let j = i + 1; j < topo.length; j++) if (cruza(topo[i]!.r, topo[j]!.r)) cruzamentos.push(`${topo[i]!.s} x ${topo[j]!.s}`);
      const colunas = [...document.querySelectorAll(".quadro-col")].map((c) => {
        const cr = box(c);
        const vazam = [...c.querySelectorAll("h2, .cs-aviso, .cs-acao .btn, .quadro-passo")].filter((e) => {
          const b = box(e);
          return b.right > cr.right + 1 || b.left < cr.left - 1;
        }).length;
        return { vazam, rolaX: c.scrollWidth > c.clientWidth + 1, barraY: getComputedStyle(c).overflowY !== "visible" };
      });
      return { cruzamentos, colunas, doc: document.documentElement.scrollWidth, conteudo: Math.round(box(document.querySelector(".quadro-pagina")!).width) };
    });
    expect(r.cruzamentos).toEqual([]);
    expect(r.doc).toBeLessThanOrEqual(largura + 1);
    for (const c of r.colunas) {
      expect(c.vazam).toBe(0);
      expect(c.rolaX).toBe(false);
      expect(c.barraY).toBe(false);
    }
    if (largura === 1920) expect(r.conteudo).toBeGreaterThan(1280);
  });
}

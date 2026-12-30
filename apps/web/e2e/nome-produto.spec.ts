import { expect, test, type Page } from "@playwright/test";
import { responderApi, SLUG } from "./fixtures";

/**
 * PET-179: o nome do produto aparece inteiro em Produtos, Vender, carrinho e Repor estoque,
 * em 375 px e em 1425 px. A quebra é só entre palavras (overflow-wrap: break-word) e o
 * cartão cresce na altura: nenhum pai com altura fixa ou overflow: hidden esconde sobra.
 */
const LARGURAS = [375, 1425];
const NOME = "Escova Rasqueadeira";

async function preparar(page: Page): Promise<void> {
  page.on("pageerror", () => {});
  await page.addInitScript((slug) => {
    window.localStorage.setItem("petsystem.refresh", "refresh-teste");
    window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
  }, SLUG);
  await page.route("**/v1/**", responderApi);
}

/** Loja só de pet shop: o Repor estoque do painel só aparece fora do layout de creche. */
async function lojaPetShop(page: Page): Promise<void> {
  await page.route("**/v1/auth/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: { id: "00000000-0000-4000-8000-000000000002", name: "Dona Teste", email: "dona@exemplo.test", role: "dono" },
        shop: {
          id: "00000000-0000-4000-8000-000000000001",
          name: "Loja Teste",
          isDemo: false,
          businessTypes: ["pet_shop"],
          plan: "teste",
          trialEndsAt: "2027-01-05T12:00:00.000Z",
          opensAt: "08:00",
          closesAt: "18:00",
          slug: SLUG,
          bookingEnabled: true,
          bookingNoticeHours: 2,
          cancelNoticeHours: 4,
          bookingWindowDays: 21,
          logoUrl: null,
          coverUrl: null,
          brandColor: null,
          brandBarColor: null,
          brandAccentColor: null,
        },
      }),
    });
  });
}

async function abrir(page: Page, rota: string, largura: number): Promise<void> {
  await page.setViewportSize({ width: largura, height: 900 });
  await page.goto(rota, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

/**
 * Mede o elemento do nome: texto exato, sem reticências, sem sobra escondida
 * (scrollHeight <= clientHeight e scrollWidth <= clientWidth) e sem palavra partida
 * no meio quando há espaço entre palavras para quebrar.
 */
async function conferirNome(page: Page, seletor: string, onde: string): Promise<void> {
  const resultado = await page.evaluate(
    ({ seletor, nome }) => {
      const els = [...document.querySelectorAll(seletor)].filter(
        (el) => (el.textContent ?? "").trim() === nome && el.getBoundingClientRect().height > 0,
      );
      if (!els.length) return { erro: `nenhum elemento "${seletor}" com o texto exato "${nome}"` };
      const el = els[0] as HTMLElement;
      const s = getComputedStyle(el);
      const problemas: string[] = [];
      if (s.overflowWrap !== "break-word") problemas.push(`overflow-wrap é "${s.overflowWrap}", esperado "break-word"`);
      if (s.textOverflow === "ellipsis") problemas.push("text-overflow é ellipsis (reticências)");
      if (s.whiteSpace === "nowrap") problemas.push("white-space é nowrap");
      if (el.scrollHeight > el.clientHeight + 1) problemas.push(`scrollHeight ${el.scrollHeight} > clientHeight ${el.clientHeight}`);
      if (el.scrollWidth > el.clientWidth + 1) problemas.push(`scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
      // Pai que esconde sobra: nenhum ancestral até a linha do cartão pode ter overflow hidden/clip.
      for (let a: Element | null = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const sa = getComputedStyle(a);
        if (sa.overflowX === "hidden" || sa.overflowX === "clip" || sa.overflowY === "hidden" || sa.overflowY === "clip") {
          problemas.push(`pai ${a.tagName.toLowerCase()}.${(a as HTMLElement).className} com overflow ${sa.overflowX}/${sa.overflowY}`);
        }
        if (a.matches(".prod-row, .prod-linha, .lines li, .low li")) break;
      }
      // Palavra partida no meio: cada linha (retângulo do texto) que não é a última deve
      // terminar em espaço; se terminar no meio de uma palavra, o anywhere partiu o nome.
      const no = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
      if (no) {
        const faixa = document.createRange();
        faixa.selectNodeContents(no);
        const retangulos = [...faixa.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
        for (let i = 0; i < retangulos.length - 1; i++) {
          const r = retangulos[i]!;
          const caret = document.caretRangeFromPoint(r.right - 1, r.top + r.height / 2);
          if (!caret) continue;
          const texto = (no.textContent ?? "").slice(0, caret.startOffset);
          if (texto && !/\s$/.test(texto)) problemas.push(`palavra partida no meio: linha termina em "${texto}"`);
        }
      }
      return problemas.length ? { erro: problemas.join("; ") } : { ok: true };
    },
    { seletor, nome: NOME },
  );
  expect(resultado, `${onde}: ${resultado.erro ?? ""}`).toEqual({ ok: true });
}

test.describe("PET-179 · nome do produto inteiro", () => {
  for (const largura of LARGURAS) {
    test(`Produtos em ${largura}px`, async ({ page }) => {
      await preparar(page);
      await lojaPetShop(page);
      await abrir(page, "/app/produtos/", largura);
      await expect(page.locator(".products .prod-nome").filter({ hasText: NOME }).first()).toBeVisible();
      await conferirNome(page, ".products .prod-nome", `Produtos em ${largura}px`);
    });

    test(`Vender em ${largura}px`, async ({ page }) => {
      await preparar(page);
      await abrir(page, "/app/vender/", largura);
      await expect(page.locator(".pos .prod-info .name").filter({ hasText: NOME }).first()).toBeVisible();
      await conferirNome(page, ".pos .prod-info .name", `Vender em ${largura}px`);
    });

    test(`carrinho em ${largura}px`, async ({ page }) => {
      await preparar(page);
      await abrir(page, "/app/vender/", largura);
      await page.getByRole("button", { name: `Adicionar ${NOME}`, exact: true }).click();
      await expect(page.locator(".lines .ln strong").filter({ hasText: NOME }).first()).toBeVisible();
      await conferirNome(page, ".lines .ln strong", `carrinho em ${largura}px`);
    });

    test(`Repor estoque em ${largura}px`, async ({ page }) => {
      await preparar(page);
      await lojaPetShop(page);
      await abrir(page, "/app/", largura);
      await page.getByRole("button", { name: "Ver mais", exact: true }).click();
      await expect(page.locator(".low .name").filter({ hasText: NOME }).first()).toBeVisible();
      await conferirNome(page, ".low .name", `Repor estoque em ${largura}px`);
    });
  }
});

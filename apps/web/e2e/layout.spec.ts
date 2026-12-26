import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { EXCECOES } from "./excecoes";
import { responderApi, SLUG } from "./fixtures";
import { descobrirRotas, urlDaRota } from "./rotas";

/**
 * PET-152 · Medição automática de layout, sem IA.
 *
 * Percorre todas as rotas do projeto (geradas das pastas com `page.tsx`) nas larguras
 * 320, 390, 430, 1280 e 1440 px, com os dados de teste e o nome comprido da creche.
 * Falha se a página ficar mais larga que a tela, um elemento passar da borda (fora de
 * área de rolagem proposital), texto ficar abaixo de 14 px ou campo abaixo de 16 px
 * no celular, ou alvo de toque menor que 40 px. A mensagem diz rota, largura, elemento
 * e medida. Exceções só em `excecoes.ts`, com motivo.
 */
const LARGURAS = [320, 390, 430, 1280, 1440];
const raizApp = fileURLToPath(new URL("../src/app", import.meta.url));
const ROTAS = descobrirRotas(raizApp);

type Falha = { regra: string; elemento: string; medida: string };

function excecaoVale(rota: string, regra: string, seletor: string): boolean {
  return EXCECOES.some(
    (e) => e.rota === rota && e.regra === regra && (e.seletor === "*" || seletor.includes(e.seletor)),
  );
}

async function preparar(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem("petsystem.refresh", "refresh-teste");
    window.localStorage.setItem(`petsystem.tutor.${"ctd-centro-de-treinamento-canino"}`, "token-tutor");
  });
  await page.route("**/v1/**", responderApi);
}

async function medir(page: Page, rota: string): Promise<Falha[]> {
  return page.evaluate((rotaAtual) => {
    const largura = window.innerWidth;
    const celular = largura <= 430;
    const falhas: { regra: string; elemento: string; medida: string }[] = [];
    const rotulo = (el: Element) => {
      const e = el as HTMLElement;
      const texto = (e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? `.${e.className.split(" ").join(".")}` : ""}${texto ? ` "${texto}"` : ""}`;
    };
    const visivel = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return false;
      const estilo = getComputedStyle(el);
      return estilo.display !== "none" && estilo.visibility !== "hidden";
    };
    const emRolagem = (el: Element) => {
      let atual: Element | null = el;
      while (atual && atual !== document.body) {
        const ox = getComputedStyle(atual).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
        atual = atual.parentElement;
      }
      return false;
    };
    const doc = document.documentElement;
    if (doc.scrollWidth > largura + 1) {
      falhas.push({ regra: "largura", elemento: "documento", medida: `scrollWidth ${doc.scrollWidth}px > tela ${largura}px` });
    }
    for (const el of document.querySelectorAll("body *")) {
      if (!visivel(el)) continue;
      const r = el.getBoundingClientRect();
      if ((r.right > largura + 1 || r.left < -1) && !emRolagem(el)) {
        falhas.push({ regra: "largura", elemento: rotulo(el), medida: `borda ${Math.round(r.left)}px..${Math.round(r.right)}px na tela de ${largura}px` });
      }
      if (celular) {
        const estilo = getComputedStyle(el);
        const temTexto = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
        if (temTexto && parseFloat(estilo.fontSize) < 14) {
          falhas.push({ regra: "texto", elemento: rotulo(el), medida: `fonte ${estilo.fontSize} < 14px` });
        }
        if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
          if (parseFloat(estilo.fontSize) < 16) {
            falhas.push({ regra: "campo", elemento: rotulo(el), medida: `fonte ${estilo.fontSize} < 16px` });
          }
        }
      }
      if (el instanceof HTMLAnchorElement || el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || el.getAttribute("role") === "button" || el.getAttribute("role") === "tab") {
        if (r.width < 40 || r.height < 40) {
          falhas.push({ regra: "toque", elemento: rotulo(el), medida: `${Math.round(r.width)}x${Math.round(r.height)}px < 40px` });
        }
      }
    }
    void rotaAtual;
    return falhas;
  }, rota);
}

test.describe("PET-152 · medição de layout", () => {
  test("a lista de rotas cobre /app, /portal, /agendar e as telas públicas", () => {
    const rotas = ROTAS.map((r) => r.rota);
    expect(rotas).toContain("/app");
    expect(rotas).toContain("/portal");
    expect(rotas).toContain("/agendar");
    expect(rotas).toContain("/");
    expect(rotas.length).toBeGreaterThanOrEqual(40);
  });

  for (const { rota } of ROTAS) {
    for (const largura of LARGURAS) {
      test(`${rota} em ${largura}px`, async ({ page }) => {
        await preparar(page);
        await page.setViewportSize({ width: largura, height: 900 });
        await page.goto(urlDaRota(rota), { waitUntil: "domcontentloaded" });
        // Espera a sessão e os dados de teste entrarem (a tela sai do estado de boot).
        await page.waitForTimeout(600);
        const falhas = await medir(page, rota);
        const uteis = falhas.filter((f) => !excecaoVale(rota, f.regra, f.elemento));
        expect(uteis, `${rota} em ${largura}px:\n${uteis.map((f) => `- ${f.regra}: ${f.elemento} (${f.medida})`).join("\n")}`).toEqual([]);
      });
    }
  }

  test("um elemento largo de propósito faz o teste falhar apontando rota e elemento", async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(urlDaRota("/"), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const div = document.createElement("div");
      div.className = "elemento-de-teste-largo";
      div.textContent = "elemento largo de propósito";
      div.style.width = "600px";
      document.body.appendChild(div);
    });
    const falhas = await medir(page, "/");
    expect(falhas.some((f) => f.regra === "largura" && f.elemento.includes("elemento-de-teste-largo"))).toBe(true);
  });
});

import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { ESTADOS, UA_IPHONE } from "./estados";
import { descreverFalhas, EXCECOES, excecaoVale, type Falha } from "./excecoes";
import { FALHAS_CONHECIDAS, falhaConhecida } from "./falhas-conhecidas";
import { responderApi, SLUG } from "./fixtures";
import { descobrirRotas, urlDaRota } from "./rotas";

/**
 * PET-152 · Medição automática de layout, sem IA.
 *
 * Percorre todas as rotas do projeto (geradas das pastas com `page.tsx`) nas larguras
 * 320, 390, 430, 1280 e 1440 px, com os dados de teste e o nome comprido da creche, e
 * também as gavetas e folhas de `estados.ts`. Falha se a página ficar mais larga que a
 * tela, um elemento passar da borda (fora de área de rolagem proposital), texto ficar
 * abaixo de 14 px ou campo abaixo de 16 px no celular, ou alvo de toque menor que 40 px.
 * A mensagem diz rota, largura, elemento e medida. Exceções só em `excecoes.ts`, com motivo.
 */
const LARGURAS = [320, 390, 430, 1280, 1440];
const CELULAR = 430;
const ROTAS = descobrirRotas(fileURLToPath(new URL("../src/app", import.meta.url)));

/** Erros de JavaScript de cada página, para dizer a causa quando o Next mostra a tela de erro. */
const errosDaPagina = new WeakMap<Page, string[]>();

async function preparar(page: Page): Promise<void> {
  const erros: string[] = [];
  errosDaPagina.set(page, erros);
  page.on("pageerror", (e) => erros.push(e.message));
  await page.addInitScript((slug) => {
    window.localStorage.setItem("petsystem.refresh", "refresh-teste");
    window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
  }, SLUG);
  await page.route("**/v1/**", responderApi);
}

/**
 * A página quebrou: o Next trocou tudo pela tela de erro ("This page couldn't load", com Reload e
 * Back). Medir essa tela só geraria falhas falsas de botão pequeno, então o teste falha aqui,
 * com a causa.
 */
async function falharSeTelaDeErro(page: Page, onde: string): Promise<void> {
  const quebrou = await page.evaluate(() => document.documentElement.id === "__next_error__");
  if (!quebrou) return;
  const causas = errosDaPagina.get(page) ?? [];
  throw new Error(`${onde}: tela de erro do Next (a página quebrou, nada foi medido). Causa: ${causas[0] ?? "sem erro de JavaScript registrado"}`);
}

async function abrir(page: Page, rota: string, largura: number): Promise<void> {
  await page.setViewportSize({ width: largura, height: 900 });
  await page.goto(urlDaRota(rota), { waitUntil: "domcontentloaded" });
  // A sessão e os dados de teste entram depois do HTML: espera a rede parar.
  await page.waitForLoadState("networkidle");
}

/** Mede a tela aberta; antes confere que ela não é a tela de erro do Next. */
async function medir(page: Page, onde: string): Promise<Falha[]> {
  await falharSeTelaDeErro(page, onde);
  return medirElementos(page);
}

/** Roda no navegador: não pode usar nada de fora da função. */
async function medirElementos(page: Page): Promise<Falha[]> {
  return page.evaluate((limiteCelular) => {
    const largura = window.innerWidth;
    const celular = largura <= limiteCelular;
    const falhas: { regra: "largura" | "texto" | "campo" | "toque"; elemento: string; medida: string }[] = [];
    const rotulo = (el: Element) => {
      const classe = typeof (el as HTMLElement).className === "string" && (el as HTMLElement).className.trim()
        ? `.${(el as HTMLElement).className.trim().split(/\s+/).join(".")}`
        : "";
      const texto = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `${el.tagName.toLowerCase()}${classe}${texto ? ` "${texto}"` : ""}`;
    };
    const visivel = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const s = getComputedStyle(el);
      return s.display !== "none" && s.visibility !== "hidden" && s.opacity !== "0";
    };
    // Área de rolagem proposital (só vale para a regra de borda): algum ancestral que rola de lado
    // DE VERDADE. Um eixo `visible` vira `auto` quando o outro não é (gaveta, folha, painel rolam só
    // na vertical), então o overflow-x computado sozinho engana: exige conteúdo mais largo que a
    // caixa (scrollWidth > clientWidth) e a caixa dentro da tela.
    const emRolagem = (el: Element) => {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if (ox !== "auto" && ox !== "scroll") continue;
        const caixa = a.getBoundingClientRect();
        if (a.scrollWidth > a.clientWidth + 1 && caixa.left >= -1 && caixa.right <= largura + 1) return true;
      }
      return false;
    };
    // Texto só para leitor de tela (recortado em 1 px) não conta como texto visível.
    const escondidoVisualmente = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width <= 1 || r.height <= 1;
    };
    const alvo = (el: Element) =>
      el instanceof HTMLButtonElement ||
      (el instanceof HTMLAnchorElement && el.hasAttribute("href")) ||
      (el instanceof HTMLInputElement && el.type !== "hidden") ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement ||
      ["button", "tab", "checkbox", "radio", "switch", "menuitem"].includes(el.getAttribute("role") ?? "");

    const doc = document.documentElement;
    if (doc.scrollWidth > largura + 1) {
      falhas.push({ regra: "largura", elemento: "página", medida: `largura ${doc.scrollWidth}px > tela ${largura}px` });
    }
    for (const el of document.querySelectorAll("body *")) {
      if (!visivel(el) || escondidoVisualmente(el)) continue;
      const r = el.getBoundingClientRect();
      if ((r.right > largura + 1 || r.left < -1) && !emRolagem(el)) {
        falhas.push({ regra: "largura", elemento: rotulo(el), medida: `vai de ${Math.round(r.left)}px a ${Math.round(r.right)}px numa tela de ${largura}px` });
      }
      const s = getComputedStyle(el);
      const campo = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
      if (celular && campo && parseFloat(s.fontSize) < 16) {
        falhas.push({ regra: "campo", elemento: rotulo(el), medida: `fonte ${s.fontSize}, mínimo 16px` });
      }
      const temTexto = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
      if (celular && !campo && temTexto && parseFloat(s.fontSize) < 14) {
        falhas.push({ regra: "texto", elemento: rotulo(el), medida: `fonte ${s.fontSize}, mínimo 14px` });
      }
      // PET-168: texto cortado. Vale para o texto desenhado por qualquer elemento (não só o que passa da
      // borda da tela): ele precisa caber inteiro no cartão e na caixa que esconde o que sobra. Reticências
      // no fim de uma linha de uma linha só são o fim aceito do texto (a Agenda); cortar sem reticências, não.
      if (temTexto && !campo && s.webkitLineClamp === "none") {
        const cortes: string[] = [];
        for (const no of el.childNodes) {
          if (no.nodeType !== Node.TEXT_NODE || (no.textContent ?? "").trim() === "") continue;
          const faixa = document.createRange();
          faixa.selectNodeContents(no);
          const t = faixa.getBoundingClientRect();
          if (t.width === 0 || t.height === 0) continue;
          const cartao = el.closest(".cs-forma");
          if (cartao) {
            const c = cartao.getBoundingClientRect();
            if (t.bottom > c.bottom + 1) cortes.push(`passa da borda do cartão (texto até ${Math.round(t.bottom)}px de altura, cartão até ${Math.round(c.bottom)}px)`);
          }
          // PET-267: o número e o rótulo dos chips de Próximos dias ficam inteiros dentro do chip.
          const chip = el.closest(".quadro-dia-chip");
          if (chip) {
            const c = chip.getBoundingClientRect();
            if (t.right > c.right + 1 || t.left < c.left - 1) cortes.push(`chip de Próximos dias cortado na horizontal (texto de ${Math.round(t.left)}px a ${Math.round(t.right)}px, chip de ${Math.round(c.left)}px a ${Math.round(c.right)}px)`);
            if (t.bottom > c.bottom + 1 || t.top < c.top - 1) cortes.push(`chip de Próximos dias cortado na vertical (texto até ${Math.round(t.bottom)}px, chip até ${Math.round(c.bottom)}px)`);
            if (chip.scrollWidth > chip.clientWidth + 1) cortes.push(`chip de Próximos dias com conteúdo mais largo que a caixa (${chip.scrollWidth}px > ${chip.clientWidth}px)`);
          }
          // Caixa que esconde o que sobra: só dentro de cartão de serviço e de linha de produto, onde o nome inteiro é regra.
          const escopo = el.closest(".cs-forma, .prod-row, .prod-linha, .quadro-dia-chip");
          if (!escopo) continue;
          for (let a: Element | null = el; a; a = a.parentElement) {
            const sa = getComputedStyle(a);
            const ellipsis = sa.textOverflow === "ellipsis" && sa.whiteSpace === "nowrap";
            if (sa.overflowX === "hidden" || sa.overflowX === "clip" || sa.overflowY === "hidden" || sa.overflowY === "clip") {
              const r2 = a.getBoundingClientRect();
              if (r2.width > 1 && r2.height > 1 && !ellipsis) {
                if (t.bottom > r2.bottom + 2 || t.top < r2.top - 2) cortes.push(`cortado na vertical por ${rotulo(a)}`);
                else if (t.right > r2.right + 1 || t.left < r2.left - 1) cortes.push(`cortado na horizontal por ${rotulo(a)}`);
              }
            }
            if (a === escopo) break;
          }
        }
        if (cortes.length) falhas.push({ regra: "texto", elemento: rotulo(el), medida: `texto cortado: ${cortes[0]}` });
      }
      // Alvo pequeno em faixa que rola de lado também falha: só a lista de exceções, com motivo, libera.
      if (alvo(el) && (r.width < 40 || r.height < 40)) {
        falhas.push({ regra: "toque", elemento: rotulo(el), medida: `${Math.round(r.width)}x${Math.round(r.height)}px, mínimo 40x40px` });
      }
    }
    return falhas;
  }, CELULAR);
}

function conferir(rota: string, largura: number, falhas: Falha[]): void {
  const reais = falhas.filter((f) => !excecaoVale(EXCECOES, rota, f) && !falhaConhecida(FALHAS_CONHECIDAS, rota, largura, f));
  expect(reais, descreverFalhas(rota, largura, reais)).toEqual([]);
}

test.describe("PET-152 · medição de layout", () => {
  for (const { rota } of ROTAS) {
    for (const largura of LARGURAS) {
      test(`${rota} em ${largura}px`, async ({ page }) => {
        await preparar(page);
        await abrir(page, rota, largura);
        conferir(rota, largura, await medir(page, `${rota} em ${largura}px`));
      });
    }
  }

  for (const estado of ESTADOS) {
    for (const largura of LARGURAS.filter((l) => !estado.soCelular || l <= CELULAR)) {
      test(`${estado.rota} com ${estado.nome} em ${largura}px`, async ({ browser }) => {
        const contexto = await browser.newContext(estado.iphone ? { userAgent: UA_IPHONE, hasTouch: true, isMobile: true } : {});
        const page = await contexto.newPage();
        await preparar(page);
        await abrir(page, estado.rota, largura);
        if (estado.botao) {
          await page.getByRole("button", { name: estado.botao, exact: true }).first().click();
          await page.waitForTimeout(400);
        }
        if (estado.iphone) await expect(page.getByTestId("install-sheet")).toBeVisible();
        conferir(`${estado.rota} (${estado.nome})`, largura, await medir(page, `${estado.rota} (${estado.nome}) em ${largura}px`));
        await contexto.close();
      });
    }
  }

  test("dentro de uma gaveta aberta, elemento largo e botão pequeno também falham", async ({ page }) => {
    await preparar(page);
    await abrir(page, "/app/clientes/ficha", 390);
    await page.getByRole("button", { name: "Atualizar vacina", exact: true }).first().click();
    await page.waitForSelector(".cr-drawer-body");
    await page.evaluate(() => {
      const corpo = document.querySelector(".cr-drawer-body")!;
      const largo = document.createElement("div");
      largo.className = "largo-na-gaveta";
      largo.textContent = "largo na gaveta";
      largo.style.width = "600px";
      const pequeno = document.createElement("button");
      pequeno.className = "pequeno-na-gaveta";
      pequeno.textContent = "x";
      pequeno.style.cssText = "width:30px;height:30px";
      corpo.append(largo, pequeno);
    });
    const mensagem = descreverFalhas("/app/clientes/ficha", 390, await medir(page, "/app/clientes/ficha em 390px"));
    expect(mensagem).toMatch(/largura: div\.largo-na-gaveta/);
    expect(mensagem).toMatch(/toque: button\.pequeno-na-gaveta "x" \(30x30px, mínimo 40x40px\)/);
  });

  test("faixa que rola de lado: o conteúdo largo passa, mas alvo pequeno dentro dela falha", async ({ page }) => {
    await preparar(page);
    await abrir(page, "/app/hoje", 390);
    // A faixa entra no `main` da AppShell, que só aparece depois do login: espera ele existir.
    await page.waitForSelector("main");
    await page.evaluate(() => {
      const faixa = document.createElement("div");
      faixa.className = "faixa-de-teste";
      faixa.style.cssText = "overflow-x:auto;width:200px;display:flex;gap:8px";
      const largo = document.createElement("div");
      largo.className = "conteudo-largo-da-faixa";
      largo.textContent = "conteúdo largo";
      largo.style.cssText = "flex:none;width:600px";
      const chip = document.createElement("button");
      chip.className = "chip-pequeno";
      chip.textContent = "x";
      chip.style.cssText = "flex:none;width:30px;height:30px";
      faixa.append(chip, largo);
      document.querySelector("main")?.prepend(faixa);
    });
    await page.waitForSelector(".faixa-de-teste");
    const mensagem = descreverFalhas("/app/hoje", 390, await medir(page, "/app/hoje em 390px"));
    expect(mensagem).not.toMatch(/largura: div\.conteudo-largo-da-faixa/);
    expect(mensagem).toMatch(/toque: button\.chip-pequeno "x"/);
  });

  test("PET-168: texto cortado pela borda de uma caixa falha, e o cartão da Agenda mostra linhas inteiras", async ({ page }) => {
    await preparar(page);
    await abrir(page, "/app/agenda", 1280);
    await expect(page.getByTestId("card-servico").first()).toBeVisible();
    // Cada linha do cartão que aparece cabe inteira: a que não cabe some (display: none).
    const sobra = await page.evaluate(() =>
      [...document.querySelectorAll(".day-grid .appt.cs")].flatMap((c) => {
        const forma = c.querySelector(".cs-forma")!.getBoundingClientRect();
        return [...c.querySelectorAll(".cs-nome, .cs-situacao, .cs-tutor, .cs-nota")]
          .filter((l) => l.getBoundingClientRect().height > 0 && l.getBoundingClientRect().bottom > forma.bottom + 1)
          .map((l) => l.className);
      }),
    );
    expect(sobra).toEqual([]);
    await page.evaluate(() => {
      const caixa = document.createElement("div");
      caixa.className = "prod-row caixa-que-corta";
      caixa.style.cssText = "width:120px;height:20px;overflow:hidden;position:fixed;top:0;left:0;z-index:99;background:#fff";
      caixa.innerHTML = "<p style='margin:0;padding-top:30px;font-size:16px'>texto cortado pela borda</p>";
      document.body.appendChild(caixa);
    });
    const mensagem = descreverFalhas("/app/agenda", 1280, await medir(page, "/app/agenda em 1280px"));
    expect(mensagem).toMatch(/texto: p "texto cortado pela borda" \(texto cortado: cortado na vertical/);
  });

  // PET-267: chips de Próximos dias (número do dia e rótulo) inteiros em 375 e 320 px; forçar o corte faz o medir falhar.
  for (const largura of [375, 320]) {
    test(`PET-267: /app/hoje em ${largura}px, os chips de Próximos dias não cortam texto`, async ({ page }) => {
      await preparar(page);
      await abrir(page, "/app/hoje", largura);
      await expect(page.locator(".quadro-dia-chip").first()).toBeVisible();
      // PET-261 itens 1 e 2: o cartão "Sem reserva" aparece, inteiro e sem reticências.
      const selo = page.getByText("Sem reserva").first();
      await expect(selo).toBeVisible();
      expect(await selo.evaluate((e) => getComputedStyle(e).textOverflow)).not.toBe("ellipsis");
      const cortados = (await medir(page, `/app/hoje em ${largura}px`)).filter((f) => f.regra === "texto" && f.medida.includes("chip de Próximos dias"));
      expect(cortados, descreverFalhas("/app/hoje", largura, cortados)).toEqual([]);
      // O medir enxerga o corte: um chip estreito com o rótulo maior que ele falha.
      await page.evaluate(() => {
        const chip = document.querySelector<HTMLElement>(".quadro-dia-chip")!;
        chip.style.cssText = "width:20px;overflow:visible";
        for (const filho of chip.querySelectorAll<HTMLElement>("b, small")) filho.style.cssText = "white-space:nowrap;overflow-wrap:normal;max-width:none";
      });
      const forcado = (await medir(page, `/app/hoje em ${largura}px`)).filter((f) => f.medida.includes("chip de Próximos dias"));
      expect(forcado.length).toBeGreaterThan(0);
    });
  }

  // PET-268: na Semana, botão de horário vazio não fica embaixo de cartão nem cobre o botão seguinte.
  test("PET-268: /app/agenda Semana em 1425px, nenhum horário vazio sob cartão nem sobre o seguinte", async ({ page }) => {
    await preparar(page);
    await abrir(page, "/app/agenda", 1425);
    await page.getByRole("button", { name: "Semana" }).click();
    await expect(page.locator(".week-grid .wk-appt").first()).toBeVisible();
    const { cartoes, slots, sobrepostosACartao, sobrepostosAoSeguinte } = await page.evaluate(() => {
      const cruza = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      let cartoes = 0;
      let slots = 0;
      const sobrepostosACartao: string[] = [];
      const sobrepostosAoSeguinte: string[] = [];
      for (const col of document.querySelectorAll(".week-grid .grid-body .col")) {
        const cards = [...col.querySelectorAll(".wk-appt")].map((c) => c.getBoundingClientRect());
        const botoes = [...col.querySelectorAll<HTMLElement>(".slot")];
        cartoes += cards.length;
        slots += botoes.length;
        botoes.forEach((b, i) => {
          const r = b.getBoundingClientRect();
          const nome = b.getAttribute("aria-label") ?? "";
          if (cards.some((c) => cruza(r, c))) sobrepostosACartao.push(nome);
          const prox = botoes[i + 1];
          if (prox && cruza(r, prox.getBoundingClientRect())) sobrepostosAoSeguinte.push(nome);
        });
      }
      return { cartoes, slots, sobrepostosACartao, sobrepostosAoSeguinte };
    });
    expect(cartoes).toBeGreaterThan(0);
    expect(slots).toBeGreaterThan(0);
    expect(sobrepostosACartao).toEqual([]);
    expect(sobrepostosAoSeguinte).toEqual([]);
  });

  test("um elemento largo de propósito faz o teste falhar apontando rota e elemento", async ({ page }) => {
    await preparar(page);
    await abrir(page, "/app/hoje", 390);
    await page.evaluate(() => {
      const div = document.createElement("div");
      div.className = "largo-de-proposito";
      div.textContent = "largo de propósito";
      div.style.width = "600px";
      document.body.appendChild(div);
    });
    const falhas = (await medir(page, "/app/hoje em 390px")).filter((f) => !excecaoVale(EXCECOES, "/app/hoje", f));
    const mensagem = descreverFalhas("/app/hoje", 390, falhas);
    expect(mensagem).toContain("/app/hoje em 390px");
    // O html tem `overflow-x: clip`: a página não rola, mas o elemento que passa da borda é apontado.
    expect(mensagem).toMatch(/largura: div\.largo-de-proposito "largo de propósito" \(vai de -?\d+px a \d+px numa tela de 390px\)/);
  });
});

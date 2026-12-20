// PET-100: captura do medidor UX — mesmo formato de /home/sessions/work/ux/<commit>/medicoes.json.
// Mede alvos de clique com menos de 40 px de altura em /app/ e /app/agenda/ (dia e semana),
// em desktop 1440x900 e notebook 1024x768, e grava PNG e medicoes.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

// O servidor não tem as libs do Chromium (libatk etc.); os .deb foram extraídos em libs/.
process.env.LD_LIBRARY_PATH = `${import.meta.dirname}/libs/root/usr/lib/x86_64-linux-gnu`;

const BASE = process.env.BASE ?? "http://localhost:3000";
// /home/sessions/work/ux é do root (755) e esta sessão não escreve lá: a captura fica em
// .uxmed/out e quem publicar copia para /home/sessions/work/ux/pet-100/.
const OUT = "/home/sessions/work/dev/pet-system/.uxmed/out";
mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [
  { nome: "desktop", largura: 1440, altura: 900 },
  { nome: "notebook", largura: 1024, altura: 768 },
];

const medir = (page) =>
  page.evaluate(() => {
    const alvos = Array.from(
      document.querySelectorAll('button, a, input, select, textarea, [role="button"]'),
    ).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.height < 40;
    });
    return { alvosPequenos: alvos.length };
  });

// O headless shell morre com SIGSYS neste servidor (seccomp); o chromium completo sobe.
const browser = await chromium.launch({ channel: "chromium" });
const medicoes = [];
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.largura, height: vp.altura } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/entrar/`);
  await page.getByRole("button", { name: /Entrar na loja de demonstração/ }).click();
  await page.waitForURL("**/app/**");
  await page.waitForLoadState("networkidle");

  await page.goto(`${BASE}/app/`);
  await page.waitForLoadState("networkidle");
  let m = await medir(page);
  await page.screenshot({ path: `${OUT}/${vp.nome}-app.png`, fullPage: false });
  medicoes.push({ viewport: vp.nome, rota: "/app/", imagem: `${vp.nome}-app.png`, ...m });

  await page.goto(`${BASE}/app/agenda/`);
  await page.waitForLoadState("networkidle");
  m = await medir(page);
  await page.screenshot({ path: `${OUT}/${vp.nome}-app-agenda.png`, fullPage: false });
  medicoes.push({ viewport: vp.nome, rota: "/app/agenda/", imagem: `${vp.nome}-app-agenda.png`, ...m });

  await page.getByRole("button", { name: "Semana", exact: true }).click();
  await page.waitForLoadState("networkidle");
  m = await medir(page);
  await page.screenshot({ path: `${OUT}/${vp.nome}-app-agenda-semana.png`, fullPage: false });
  medicoes.push({ viewport: vp.nome, rota: "/app/agenda/?view=semana", imagem: `${vp.nome}-app-agenda-semana.png`, ...m });
  await ctx.close();
}
await browser.close();
writeFileSync(`${OUT}/medicoes.json`, JSON.stringify(medicoes, null, 1));
console.log(JSON.stringify(medicoes));
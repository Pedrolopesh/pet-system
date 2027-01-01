import { expect, test, type Page } from "@playwright/test";
import type { TutorMe, TutorPetDay } from "@petsystem/contracts";
import { descreverFalhas } from "./excecoes";
import { responderApi, SLUG } from "./fixtures";

/**
 * PET-232 · Dia aberto do pet (aba "Dia do pet" do portal) em 320, 390, 402, 430, 1280 e 1440 px,
 * com o dia da Mel, com dia vazio e com 2 pets. Mede estouro de largura, texto pequeno e alvo de
 * toque, e guarda a captura de cada largura em test-results.
 */
const LARGURAS = [320, 390, 402, 430, 1280, 1440];
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MEL = id(301);
const REX = id(302);
const vazio = { arrivedAt: null, readyAt: null, departedAt: null };

const midia = (n: number, kind: "foto" | "video") => ({
  id: id(400 + n),
  kind,
  url: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='600' height='400'><rect width='600' height='400' fill='%23cfe3d4'/></svg>",
  contentType: kind === "foto" ? "image/jpeg" : "video/mp4",
  sizeBytes: 1,
  transcript: null,
  transcriptState: "nenhuma" as const,
});
const post = (n: number, moment: TutorPetDay["posts"][number]["moment"], caption: string, media: ReturnType<typeof midia>[], petId = MEL) => ({
  id: id(500 + n),
  day: "2026-12-26",
  caption,
  createdAt: "2026-12-26T15:10:00.000Z",
  origin: "manual" as const,
  pets: [{ id: petId, name: "Mel de Almas de Ouro e Prata" }],
  media,
  moment,
});

const diaDaMel: TutorPetDay = {
  petId: MEL,
  day: "2026-12-26",
  status: { arrivedAt: "2026-12-26T11:30:00.000Z", readyAt: null, departedAt: null },
  posts: [
    post(1, "almoco", "Comeu a ração toda e ainda pediu mais um pouquinho, sem deixar nenhum grão na tigela.", [midia(1, "foto"), midia(2, "foto")]),
    post(2, "passeio", "Passeio no pátio grande com a turma.", [midia(3, "video")]),
    post(3, null, "Dia tranquilo, brincou bastante e dormiu no fim da tarde.", []),
  ],
};

const pets = (qtd: number): TutorMe["pets"] =>
  [
    { id: MEL, name: "Mel de Almas de Ouro e Prata", species: "cao", breed: "Labrador", pickupAddress: null, photoUrl: null, vaccines: [] },
    { id: REX, name: "Rex", species: "cao", breed: "Vira-lata", pickupAddress: null, photoUrl: null, vaccines: [] },
  ].slice(0, qtd) as TutorMe["pets"];

async function abrirDia(page: Page, largura: number, opcoes: { pets: number; dia: (petId: string) => TutorPetDay }): Promise<void> {
  await page.addInitScript((slug) => {
    window.localStorage.setItem(`petsystem.tutor.${slug}`, "token-tutor");
  }, SLUG);
  await page.route("**/v1/**", responderApi);
  // As rotas registradas por último valem primeiro: estas duas trocam só o que o card precisa.
  await page.route("**/v1/tutor/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...tutorBase, pets: pets(opcoes.pets) }) }),
  );
  await page.route("**/v1/tutor/diary/day**", (route) => {
    const petId = new URL(route.request().url()).searchParams.get("petId") ?? MEL;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(opcoes.dia(petId)) });
  });
  await page.setViewportSize({ width: largura, height: 900 });
  await page.goto(`/portal/?loja=${SLUG}&tab=dia`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".dia-aberto")).toBeVisible();
  await expect(page.locator(".dia-faixa")).toBeVisible();
}

const tutorBase = {
  shop: {
    name: "CTD - Centro de Treinamento Canino",
    slug: SLUG,
    businessTypes: ["creche"],
    opensAt: "08:00",
    closesAt: "18:00",
    bookingNoticeHours: 2,
    cancelNoticeHours: 4,
    bookingWindowDays: 21,
    isDemo: false,
    services: [],
    logoUrl: null,
    coverUrl: null,
    brandColor: null,
    brandBarColor: null,
    brandAccentColor: null,
  },
  client: { id: id(22), name: "Maria das Dores de Souza e Silva", phone: "48999990000", email: "tutor@exemplo.test", pickupAddress: "" },
  upcoming: [],
  past: [],
  notices: [],
};

/** Mede só a tela do dia aberto: estouro de largura, texto pequeno no celular e alvo de toque. */
async function medir(page: Page): Promise<{ regra: string; elemento: string; medida: string }[]> {
  return page.evaluate(() => {
    const largura = window.innerWidth;
    const falhas: { regra: string; elemento: string; medida: string }[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > largura + 1) falhas.push({ regra: "largura", elemento: "página", medida: `${doc.scrollWidth}px > ${largura}px` });
    const raiz = document.querySelector(".dia-aberto")!;
    for (const el of raiz.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const rotulo = `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).split(" ").join(".")}`;
      const rolagem = el.closest(".dia-pets");
      if ((r.right > largura + 1 || r.left < -1) && !(rolagem && rolagem !== el)) falhas.push({ regra: "borda", elemento: rotulo, medida: `${Math.round(r.left)}-${Math.round(r.right)} em ${largura}` });
      const temTexto = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
      if (temTexto && parseFloat(getComputedStyle(el).fontSize) < 14) falhas.push({ regra: "texto", elemento: rotulo, medida: getComputedStyle(el).fontSize });
      const alvo = el instanceof HTMLButtonElement || el.getAttribute("role") === "tab";
      if (alvo && (r.width < 40 || r.height < 40)) falhas.push({ regra: "toque", elemento: rotulo, medida: `${Math.round(r.width)}x${Math.round(r.height)}` });
    }
    return falhas;
  });
}

const fim = (falhas: { regra: string; elemento: string; medida: string }[], onde: string) =>
  expect(falhas, descreverFalhas(onde, 0, falhas as never)).toEqual([]);

test.describe("PET-232 · dia aberto do pet", () => {
  for (const largura of LARGURAS) {
    test(`dia da Mel em ${largura}px`, async ({ page }, info) => {
      await abrirDia(page, largura, { pets: 1, dia: () => diaDaMel });
      await expect(page.getByRole("region", { name: "Almoço" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Passeio" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Relato do dia" })).toBeVisible();
      await expect(page.locator(".dia-faixa li.feito")).toHaveCount(1);
      await expect(page.locator(".dia-faixa li.pendente")).toHaveCount(2);
      await page.screenshot({ path: info.outputPath(`dia-da-mel-${largura}.png`), fullPage: true });
      fim(await medir(page), `dia da Mel em ${largura}px`);
    });

    test(`dia vazio em ${largura}px`, async ({ page }, info) => {
      await abrirDia(page, largura, { pets: 1, dia: (petId) => ({ petId, day: "2026-12-26", status: vazio, posts: [] }) });
      await expect(page.getByText("Ainda não tem fotos hoje")).toBeVisible();
      await page.screenshot({ path: info.outputPath(`dia-vazio-${largura}.png`), fullPage: true });
      fim(await medir(page), `dia vazio em ${largura}px`);
    });

    test(`2 pets em ${largura}px: trocar no seletor mostra só o pet escolhido`, async ({ page }, info) => {
      await abrirDia(page, largura, {
        pets: 2,
        dia: (petId) =>
          petId === MEL ? diaDaMel : { petId, day: "2026-12-26", status: vazio, posts: [post(9, "esteira", "Esteira do Rex", [], REX)] },
      });
      await expect(page.getByRole("region", { name: "Almoço" })).toBeVisible();
      await page.getByRole("tab", { name: /Rex/ }).click();
      await expect(page.getByRole("region", { name: "Esteira" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Almoço" })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath(`dois-pets-${largura}.png`), fullPage: true });
      fim(await medir(page), `2 pets em ${largura}px`);
    });
  }
});

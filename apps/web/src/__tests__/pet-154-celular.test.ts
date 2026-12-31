import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CTD_THEME, contrast, themeVars } from "@/lib/theme";

const raiz = process.cwd();
const css = (f: string) => readFileSync(join(raiz, "src/styles", f), "utf8");
const celular = css("celular.css");
const pet154 = celular.slice(celular.indexOf("PET-154"));
const tsx = (f: string) => readFileSync(join(raiz, "src", f), "utf8");

describe("PET-154 · telas que quebravam no celular e texto ilegível", () => {
  it("o bloco do PET-154 fica no celular.css, o último a carregar", () => {
    expect(celular).toContain("PET-154");
    const layout = tsx("app/layout.tsx");
    const imports = [...layout.matchAll(/import "@\/styles\/([\w-]+)\.css";/g)].map((m) => m[1]);
    expect(imports.at(-1)).toBe("celular");
  });

  it("Entrar e criar conta: coluna única com minmax(0, 1fr) e campos que encolhem (320 px)", () => {
    expect(pet154).toMatch(/\.auth \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(pet154).toMatch(/\.auth-panel \{ grid-template-columns: minmax\(0, 1fr\); min-width: 0;/);
    expect(pet154).toMatch(/\.auth-box \{ min-width: 0; max-width: 100%; \}/);
    expect(pet154).toMatch(/\.auth-box \.input,[^}]*max-width: 100%/);
  });

  it("Entrar no computador: 'System' do logo no painel escuro usa a cor de texto da barra, não a da marca", () => {
    expect(pet154).toMatch(/\.auth\.creche \.auth-side \.logo\.light b \{ color: var\(--on-barra/);
    const t = themeVars(["creche"])!;
    expect(contrast(t["--on-barra"], t["--barra"])).toBeGreaterThanOrEqual(4.5);
  });

  it("página da creche: grade do topo, botões e cartão da agenda cabem em 320 px", () => {
    expect(pet154).toMatch(/\.hero-grid,\s*\.split \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(pet154).toMatch(/\.hero \.ctas \.btn \{ min-width: 0; max-width: 100%; white-space: normal;/);
    expect(pet154).toMatch(/\.media \.mock \{ min-width: 0; max-width: 100%;/);
  });

  it("portal e reservas: topo sem altura fixa, nome quebra por palavra e não cobre o conteúdo", () => {
    expect(pet154).toMatch(/\.portal-bar \{ height: auto; min-height: 64px; flex-wrap: wrap;/);
    expect(pet154).toMatch(/\.portal-bar \.portal-brand \{ flex: 1 1 100%; min-width: 0; \}/);
    expect(pet154).toMatch(/overflow-wrap: break-word;\s*word-break: normal;\s*hyphens: none;/);
    expect(pet154).not.toMatch(/\.portal-name strong[^}]*overflow-wrap: anywhere/);
  });

  it("agendamento, etapa Confirmar: cartão de uma coluna que encolhe, observação e botões na caixa", () => {
    expect(pet154).toMatch(/\.booking \.panel \{ grid-template-columns: minmax\(0, 1fr\); min-width: 0; \}/);
    expect(pet154).toMatch(/\.booking \.panel textarea \{ min-width: 0; max-width: 100%; box-sizing: border-box; \}/);
    expect(pet154).toMatch(/\.booking \.form-actions \{ flex-wrap: wrap;/);
    expect(pet154).toMatch(/\.booking \.form-actions \.btn \{ min-height: 44px; max-width: 100%; white-space: normal; \}/);
    const fluxo = tsx("components/portal/BookingFlow.tsx");
    expect(fluxo).toContain('className="card panel rise"');
    expect(fluxo).toContain("Confirmar agendamento");
  });

  it("Financeiro por serviço: o valor tem largura do texto e no celular sobe para a linha do nome", () => {
    expect(pet154).toMatch(/\.cats li \{ grid-template-columns: minmax\(96px, auto\) minmax\(0, 1fr\) auto; \}/);
    expect(pet154).toMatch(/\.cats strong \{ white-space: nowrap; \}/);
    expect(pet154).toMatch(/\.cats li \{ grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(pet154).toMatch(/\.cats li > \.track \{ grid-column: 1 \/ -1; grid-row: 2; \}/);
    // a causa: a coluna do valor tinha 42 px
    expect(css("app.css")).toMatch(/\.cats li \{[^}]*grid-template-columns: 90px 1fr 42px;/);
    expect(tsx("components/app/FinanceiroPorServico.tsx")).toContain('<ul className="cats">');
  });

  it("texto escuro sobre faixa escura (Atendimento, Marketing, Configurações): o .who do menu lateral não vaza", () => {
    // a causa: .who é a placa escura do menu lateral
    expect(css("app.css")).toMatch(/\.shell\.creche \.who \{\s*background: var\(--theme-dark-soft\);/);
    expect(pet154).toMatch(/\.shell\.creche \.members \.who,\s*\.shell\.creche \.support-item \.who \{\s*background: transparent;/);
    expect(pet154).toMatch(/\.shell\.creche \.support-item \.who strong \{ color: var\(--ink\);/);
    expect(pet154).toMatch(/\.shell\.creche \.support-item \.who small \{ color: var\(--muted\); opacity: 1;/);
    const t = themeVars(["creche"])!;
    expect(contrast(t["--ink"], t["--surface"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--muted"], t["--surface"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(CTD_THEME.muted, CTD_THEME.bg)).toBeGreaterThanOrEqual(4.5);
    for (const f of ["components/app/SupportBoard.tsx", "components/app/MarketingBoard.tsx", "components/app/MarketingTips.tsx"]) {
      expect(tsx(f)).toContain('className="who"');
    }
    expect(tsx("app/app/configuracoes/page.tsx")).toContain('className="who"');
  });

  it("Pessoas com acesso: a linha quebra e o botão Remover fica dentro da tela em 320 px", () => {
    expect(pet154).toMatch(/\.members li \{ flex-wrap: wrap; min-width: 0; \}/);
    expect(pet154).toMatch(/\.members \.who \{ flex: 1 1 160px; min-width: 0; \}/);
    expect(pet154).toMatch(/\.members li > \.icon-btn \{ flex: none; width: 44px; height: 44px; \}/);
  });

  it("calendário: etiqueta cabe no dia e, no celular, só o ponto de cor aparece (já não corta, PET-145)", () => {
    expect(pet154).toMatch(/\.cal-cell \{ min-width: 0; overflow: hidden; \}/);
    expect(pet154).toMatch(/\.cal-d \{ flex-wrap: wrap;/);
    expect(css("creche.css")).toMatch(/\.cal-tag, \.cal-ev, \.cal-txt \{ position: absolute; width: 1px;/);
  });

  it("menu do topo no computador: o ícone não encolhe com nome de creche comprido", () => {
    expect(pet154).toMatch(/\.shell \.top-nav a \{ flex: none; \}/);
    expect(pet154).toMatch(/\.shell \.top-nav a svg \{ flex: none; width: 20px; height: 20px; min-width: 20px; \}/);
  });

  it("o .who corrigido não alcança o Hoje: nenhuma regra do celular.css toca .next-list nem .sales-list (reticências do PET-90/94)", () => {
    const seletores = [...celular.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].map((m) => m[1]!).join("\n");
    expect(seletores).not.toMatch(/next-list/);
    expect(seletores).not.toMatch(/sales-list/);
    expect(seletores).not.toMatch(/\.content \.who/);
    expect(css("app.css")).toMatch(/\.dash \.next-list \.who strong,\s*\.dash \.next-list \.who small \{[^}]*text-overflow: ellipsis;/);
  });

  it("agenda no celular: pet e hora na 1ª linha, tutor, serviço e profissional embaixo, tudo em 15 px, status em etiqueta", () => {
    expect(pet154).toMatch(/\.list-appt \.cs-linha-nome \{ order: 1; flex-wrap: nowrap;/);
    expect(pet154).toMatch(/\.list-appt \.cs-tutor \{ order: 2; \}/);
    expect(pet154).toMatch(/\.list-appt \.cs-situacao \{ order: 3;/);
    expect(pet154).toMatch(/\.list-appt \.list-appt-pro \{ order: 4; \}/);
    expect(pet154).toMatch(/\.list-appt \.cs-nome small \{ font-size: 15px;/);
    expect(pet154).toMatch(/\.list-appt \.cs-nota \{[^}]*border: 1px solid var\(--line-strong\);[^}]*font-size: 15px;/);
    expect(tsx("components/app/AgendaBoard.tsx")).toContain('<small className="cs-tutor">Tutor: {a.client.name}</small>');
  });

  it("Atendimento: prévia e subtítulo em 15 px, hora em 14 px", () => {
    expect(pet154).toMatch(/\.support-item \.support-item-preview \{ color: var\(--muted\); font-size: 15px; \}/);
    expect(pet154).toMatch(/\.support-item \.support-item-when \{ color: var\(--muted\); font-size: 14px; \}/);
    expect(pet154).toMatch(/\.shell \.page-head p \{ font-size: 15px; \}/);
  });

  it("alvos de toque de 40 px: nome da creche, selo Demo, sair e ações das listas (Vacinas)", () => {
    expect(pet154).toMatch(/\.shell \.topbar \.brand \{ min-height: 44px; \}/);
    expect(pet154).toMatch(/\.shell \.topbar \.demo \{ min-width: 40px; min-height: 40px;/);
    expect(pet154).toMatch(/\.shell \.topbar \.topbar-user \.icon-btn \{ min-width: 44px; min-height: 44px; \}/);
    expect(pet154).toMatch(/\.cr-open,\s*\.cr-link,\s*\.cr-chip,\s*\.cr-pager \.btn \{ min-height: 44px; \}/);
  });

  it("Hoje: etiqueta de grupo e abas em 15 px, e as abas ficam numa faixa só que rola de lado (PET-211)", () => {
    expect(pet154).toMatch(/\.turma-plate-name,[^}]*\.quadro-aba \{ font-size: 15px; \}/);
    expect(pet154).toMatch(/\.quadro-pagina \.quadro-abas,\s*\.quadro-abas \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(pet154).toMatch(/\.quadro-abas::after \{\s*content: none;/);
  });

  it("Pets e Vacinas no celular: o cartão tem fundo próprio e nenhum texto branco sobre branco", () => {
    const planta = css("planta.css");
    expect(planta).toMatch(/\.cr-row\.pt\.pet-card \{[^}]*background: var\(--surface\);/);
    expect(planta).not.toMatch(/\.cr-row\.pt\.pet-card[^{]*\{[^}]*color: #fff/);
  });
});

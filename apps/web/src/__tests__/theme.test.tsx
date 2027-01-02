import { PERMISSIONS } from "@petsystem/contracts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { useBrandTheme } from "@/lib/brand";
import { CRECHE_MAX_VISIBLE, menuFor, NAV } from "@/lib/menu";
import { contrast, CTD_THEME, MIN_BUTTON_CONTRAST, onPrimary, themeVars } from "@/lib/theme";

afterEach(cleanup);
const root = () => document.documentElement.style;
const everything = () => true;
const nothing = () => false;

describe("contraste do botão principal", () => {
  it("petróleo do Design A leva texto branco, com mais de 4,5:1", () => {
    expect(onPrimary(CTD_THEME.primary)).toBe("#ffffff");
    expect(contrast(CTD_THEME.primary, "#ffffff")).toBeGreaterThan(4.5);
  });

  it("destaque dourado leva texto escuro", () => {
    expect(onPrimary("#c9a227")).toBe("#111111");
    expect(contrast("#c9a227", "#111111")).toBeGreaterThan(7.7);
    expect(contrast("#c9a227", "#111111")).toBeLessThan(8);
  });

  it("qualquer marca fica com pelo menos 4,5:1, sem exceção", () => {
    for (const c of [
      "#c9a227",
      "#ffeb3b",
      "#2563eb",
      "#047857",
      "#ba2bd2",
      "#ff7a00",
      "#00bcd4",
      "#7c3aed",
      "#e11d48",
      "#888888",
      "#f5f5f5",
      "#222222",
    ]) {
      expect(contrast(c, onPrimary(c))).toBeGreaterThanOrEqual(MIN_BUTTON_CONTRAST);
    }
  });
});

describe("tokens do tema", () => {
  it("loja sem creche não recebe tema (vale o Design A do base.css)", () => {
    expect(themeVars(["petshop"])).toBeNull();
    expect(themeVars(["clinica"])).toBeNull();
    expect(themeVars(undefined)).toBeNull();
  });

  it("loja com creche recebe o Design A: ação petróleo, barra petróleo-escuro e destaque dourado", () => {
    const v = themeVars(["creche", "petshop"])!;
    expect(v["--brand"]).toBe("#0b6570");
    expect(v["--on-brand"]).toBe("#ffffff");
    expect(v["--theme-dark"]).toBe("#17313b");
    expect(v["--barra"]).toBe("#17313b");
    expect(v["--acao"]).toBe("#0b6570");
    expect(v["--destaque"]).toBe("#c9a227");
    expect(v["--svc-creche"]).toBe("#a03a7a");
    expect(v["--svc-hotel"]).toBe("#43378c");
    expect(v["--svc-banho"]).toBe("#1c66b2");
  });

  it("outra marca troca só barra, ação e destaque; estado e serviço ficam fixos", () => {
    const azul = themeVars(["creche"], "#2563eb")!;
    expect(azul["--brand"]).toBe("#2563eb");
    expect(azul["--on-brand"]).toBe("#ffffff");
    expect(azul["--barra"]).toBe("#2563eb");
    expect(azul["--acao"]).toBe("#2563eb");
    expect(azul["--destaque"]).toBe("#2563eb");
    expect(azul["--svc-creche"]).toBe("#a03a7a");
    expect(azul["--ok"]).toBe("#23633e");
    const outra = themeVars(["creche"], null, { ...CTD_THEME, primary: "#2563eb", dark: "#1e293b" })!;
    expect(outra["--brand"]).toBe("#2563eb");
    expect(outra["--theme-dark"]).toBe("#1e293b");
  });

  it("o gancho aplica na página e desfaz ao sair", () => {
    function Probe({ types }: { types: string[] }) {
      useBrandTheme(null, types);
      return null;
    }
    const { unmount } = render(<Probe types={["creche"]} />);
    expect(root().getPropertyValue("--brand")).toBe("#0b6570");
    expect(root().getPropertyValue("--on-brand")).toBe("#ffffff");
    unmount();
    expect(root().getPropertyValue("--brand")).toBe("");
    expect(root().getPropertyValue("--on-brand")).toBe("");
    render(<Probe types={["petshop"]} />);
    expect(root().getPropertyValue("--brand")).toBe("");
  });
});

describe("menu por tipo de negócio", () => {
  it("creche: sete itens à vista e o resto em grupos (PET-61)", () => {
    const m = menuFor(["creche"], everything);
    expect(m.creche).toBe(true);
    if (!m.creche) return;
    expect(m.top.map((i) => i.label)).toEqual(["Painel"]);
    const grupos = Object.fromEntries(m.groups.map((g) => [g.title, g.items.map((i) => i.label)]));
    expect(grupos["Dia a dia"]).toEqual(["Hoje", "Rota do dia", "Agenda", "Diário", "Reservas", "Calendário"]);
    // PET-143: Marketing e Instagram nascem desligados na creche; o dono liga em Configurações.
    expect(grupos["Comunicação"]).toEqual(["Avisos", "Atendimento"]);
    for (const g of m.groups) expect(m.top.length + g.items.length).toBeLessThanOrEqual(CRECHE_MAX_VISIBLE);
    expect(grupos["Cadastro"]).toEqual(["Pets e tutores", "Serviços e preços", "Pacotes e transporte", "Saldos de pacotes", "Vagas por dia", "Vacinas"]);
    expect(grupos["Gestão"]).toEqual(["Financeiro", "Equipe", "Regras da creche", "Marca da creche", "Permissões", "Configurações"]);
  });

  it("com o grupo da área aberto, nunca passa de 7 links à vista (PET-17, revisão)", () => {
    for (const types of [["petshop"], ["clinica"]]) {
      const m = menuFor(types, everything);
      const maior = Math.max(...m.groups.map((g) => g.items.length));
      expect(m.top.length + maior).toBeLessThanOrEqual(CRECHE_MAX_VISIBLE);
    }
  });

  it("no máximo 7 itens à vista, com todos os grupos fechados", () => {
    const m = menuFor(["creche"], everything);
    if (!m.creche) throw new Error("esperava o menu da creche");
    expect(m.top.length).toBeLessThanOrEqual(CRECHE_MAX_VISIBLE);
  });

  it("sem permissão de Relatórios o item sai do menu, ainda dentro do limite", () => {
    const semRelatorio = (p: keyof typeof PERMISSIONS) => p !== "manageShop";
    const m = menuFor(["creche"], semRelatorio);
    if (!m.creche) throw new Error("esperava o menu da creche");
    expect(m.groups.flatMap((g) => g.items.map((i) => i.label))).not.toContain("Relatórios");
    expect(m.top.length).toBeLessThanOrEqual(CRECHE_MAX_VISIBLE);
  });

  it("Vender e Clínica saem do menu da creche, mas as rotas continuam existindo", () => {
    const m = menuFor(["creche", "petshop", "clinica"], everything);
    if (!m.creche) throw new Error("esperava o menu da creche");
    const hrefs = [...m.top, ...m.groups.flatMap((g) => g.items)].map((i) => i.href);
    expect(hrefs).not.toContain("/app/vender/");
    expect(hrefs).not.toContain("/app/clinica/");
    for (const p of ["vender", "clinica", "relatorios"]) {
      expect(existsSync(join(process.cwd(), "src/app/app", p, "page.tsx"))).toBe(true);
    }
  });

  it("só pet shop: três itens à vista e o resto em grupos de até quatro", () => {
    const m = menuFor(["petshop"], everything);
    expect(m.creche).toBe(false);
    expect(m.top.map((i) => i.label)).toEqual(["Painel", "Agenda", "Vender"]);
    expect(m.groups.map((g) => g.title)).toEqual(["Pets", "Loja", "Gestão"]);
    expect(m.groups[2]?.items.map((i) => i.label)).toEqual(["Equipe", "Atendimento", "Marketing", "Configurações"]);
  });

  it("só clínica: a Clínica fica no grupo Pets e o menu segue com as 12 páginas", () => {
    const m = menuFor(["clinica"], everything);
    expect(m.creche).toBe(false);
    expect(m.groups.flatMap((g) => g.items.map((i) => i.label))).toContain("Clínica");
    expect(m.top.length + m.groups.reduce((n, g) => n + g.items.length, 0)).toBe(12);
  });

  it("o menu da creche respeita as permissões de hoje: sem gerenciar a loja, sai Relatórios", () => {
    const m = menuFor(["creche"], nothing);
    if (!m.creche) throw new Error("esperava o menu da creche");
    const labels = m.groups.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).not.toContain("Relatórios");
    expect(Object.keys(PERMISSIONS)).toContain("manageShop");
  });

  it("toda página de hoje continua no menu de quem não tem creche", () => {
    const m = menuFor(["petshop", "clinica"], everything);
    if (m.creche) throw new Error("esperava o menu padrão");
    const achadas = new Set([...m.top, ...m.groups.flatMap((g) => g.items)].map((i) => i.href));
    for (const n of NAV.filter((x) => !x.creche)) expect(achadas.has(n.href)).toBe(true);
  });
});

describe("cabeçalho do portal do tutor", () => {
  const creche = { name: "CTD", businessTypes: ["creche"] };

  it("creche: logo e nome à esquerda, 'Portal do tutor', nome e avatar do tutor à direita", () => {
    const { container } = render(
      <PortalFrame slug="ctd" shop={creche} tutorName="Ana Souza">
        x
      </PortalFrame>,
    );
    expect(container.querySelector(".portal.creche")).not.toBeNull();
    // Sem logo próprio: iniciais da loja, nunca o logo da CTD (PET-271).
    expect(container.querySelector(".portal-brand img")).toBeNull();
    expect(container.querySelector(".portal-brand .portal-mark")!.textContent).toBe("C");
    expect(container.innerHTML).not.toContain("ctd-logo.png");
    expect(container.querySelector(".portal-name strong")!.textContent).toBe("CTD");
    expect(screen.getByText("Portal do tutor")).toBeTruthy();
    expect(container.querySelector(".portal-tutor")!.textContent).toContain("Ana Souza");
    expect(container.querySelector(".portal-tutor .avatar")!.textContent).toBe("AS");
  });

  it("creche com logo própria usa a logo da loja", () => {
    const { container } = render(
      <PortalFrame slug="ctd" shop={{ ...creche, logoUrl: "https://img.exemplo.com/l.webp" }}>
        x
      </PortalFrame>,
    );
    expect(container.querySelector<HTMLImageElement>(".portal-logo")!.src).toBe("https://img.exemplo.com/l.webp");
  });

  it("loja sem creche fica como hoje: sem tema, sem 'Portal do tutor' e sem avatar", () => {
    const { container } = render(
      <PortalFrame slug="pet" shop={{ name: "Pet Feliz", businessTypes: ["petshop"] }} tutorName="Ana Souza">
        x
      </PortalFrame>,
    );
    expect(container.querySelector(".portal.creche")).toBeNull();
    expect(container.querySelector(".portal-tutor")).toBeNull();
    expect(container.textContent).not.toContain("Portal do tutor");
    expect(container.querySelector(".portal-mark")).not.toBeNull();
  });
});

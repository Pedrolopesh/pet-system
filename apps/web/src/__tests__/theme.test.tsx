import { PERMISSIONS } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { useBrandTheme } from "@/lib/brand";
import { CRECHE_MENU, menuFor, NAV } from "@/lib/menu";
import { contrast, CTD_THEME, MIN_BUTTON_CONTRAST, onPrimary, themeVars } from "@/lib/theme";

afterEach(cleanup);
const root = () => document.documentElement.style;
const everything = () => true;
const nothing = () => false;

describe("contraste do botão principal", () => {
  it("dourado da CTD leva texto escuro, com 7,8:1", () => {
    expect(onPrimary(CTD_THEME.primary)).toBe("#111111");
    expect(contrast(CTD_THEME.primary, "#111111")).toBeGreaterThan(7.7);
    expect(contrast(CTD_THEME.primary, "#111111")).toBeLessThan(8);
  });

  it("roxo do Pet System continua com texto branco", () => {
    expect(onPrimary("#ba2bd2")).toBe("#ffffff");
  });

  it("qualquer marca fica com pelo menos 4,5:1, sem exceção", () => {
    for (const c of ["#c9a227", "#ffeb3b", "#2563eb", "#047857", "#ba2bd2", "#ff7a00", "#00bcd4", "#7c3aed", "#e11d48", "#888888", "#f5f5f5", "#222222"]) {
      expect(contrast(c, onPrimary(c))).toBeGreaterThanOrEqual(MIN_BUTTON_CONTRAST);
    }
  });
});

describe("tokens do tema", () => {
  it("loja sem creche não recebe tema (vale o roxo)", () => {
    expect(themeVars(["petshop"])).toBeNull();
    expect(themeVars(["clinica"])).toBeNull();
    expect(themeVars(undefined)).toBeNull();
  });

  it("loja com creche recebe a CTD: dourado, texto escuro e preto", () => {
    const v = themeVars(["creche", "petshop"])!;
    expect(v["--brand"]).toBe("#c9a227");
    expect(v["--on-brand"]).toBe("#111111");
    expect(v["--theme-dark"]).toBe("#111111");
  });

  it("outra marca troca só os tokens, e o texto do botão acompanha a luminância", () => {
    const azul = themeVars(["creche"], "#2563eb")!;
    expect(azul["--brand"]).toBe("#2563eb");
    expect(azul["--on-brand"]).toBe("#ffffff");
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
    expect(root().getPropertyValue("--brand")).toBe("#c9a227");
    expect(root().getPropertyValue("--on-brand")).toBe("#111111");
    unmount();
    expect(root().getPropertyValue("--brand")).toBe("");
    expect(root().getPropertyValue("--on-brand")).toBe("");
    render(<Probe types={["petshop"]} />);
    expect(root().getPropertyValue("--brand")).toBe("");
  });
});

describe("menu por tipo de negócio", () => {
  it("menu aprovado da creche tem 10 itens, na ordem do desenho", () => {
    expect(CRECHE_MENU.flatMap((g) => g.items.map((i) => i.label))).toEqual([
      "Painel", "Calendário", "Avisos", "Serviços e preços", "Pacotes e transporte", "Vagas por dia", "Vacinas", "Financeiro", "Marca da creche", "Permissões",
    ]);
  });

  it("só pet shop: o menu atual de 10 itens, igual ao de hoje", () => {
    const m = menuFor(["petshop"], everything);
    expect(m.creche).toBe(false);
    if (m.creche) return;
    expect(m.items.map((i) => i.label)).toEqual([
      "Painel", "Agenda", "Diário", "Vender", "Vendas", "Clientes e pets", "Produtos e serviços", "Equipe", "Relatórios", "Configurações",
    ]);
  });

  it("só clínica: o mesmo menu de hoje, com a Clínica", () => {
    const m = menuFor(["clinica"], everything);
    expect(m.creche).toBe(false);
    if (!m.creche) expect(m.items).toHaveLength(11);
  });

  it("creche: Financeiro, Vacinas e os demais sem tela aparecem como em breve (sem href)", () => {
    const m = menuFor(["creche"], everything);
    expect(m.creche).toBe(true);
    if (!m.creche) return;
    const soon = m.groups.flatMap((g) => g.items).filter((i) => !i.href).map((i) => i.label);
    expect(soon).toContain("Financeiro");
    expect(soon).toContain("Vacinas");
    expect(soon).toHaveLength(9);
  });

  it("loja mista: Vender, Clínica, Clientes e pets, Equipe e Configurações seguem acessíveis em Outras áreas", () => {
    const m = menuFor(["creche", "petshop", "clinica"], everything);
    if (!m.creche) throw new Error("esperava o menu da creche");
    const labels = m.others.map((i) => i.label);
    for (const l of ["Vender", "Clínica", "Clientes e pets", "Equipe", "Configurações"]) expect(labels).toContain(l);
    // nada some: toda página de hoje está no aprovado ou em Outras áreas
    const achadas = new Set([...m.others.map((i) => i.href), "/app/"]);
    for (const n of NAV) expect(achadas.has(n.href)).toBe(true);
  });

  it("Outras áreas respeita as permissões e o tipo de negócio de hoje", () => {
    const m = menuFor(["creche"], nothing);
    if (!m.creche) throw new Error("esperava o menu da creche");
    const labels = m.others.map((i) => i.label);
    expect(labels).not.toContain("Relatórios");
    expect(labels).not.toContain("Clínica");
    expect(labels).toContain("Vender");
    expect(Object.keys(PERMISSIONS)).toContain("manageShop");
  });
});

describe("cabeçalho do portal do tutor", () => {
  const creche = { name: "CTD", businessTypes: ["creche"] };

  it("creche: logo e nome à esquerda, 'Portal do tutor', nome e avatar do tutor à direita", () => {
    const { container } = render(<PortalFrame slug="ctd" shop={creche} tutorName="Ana Souza">x</PortalFrame>);
    expect(container.querySelector(".portal.creche")).not.toBeNull();
    expect(container.querySelector<HTMLImageElement>(".portal-brand img.portal-logo")!.getAttribute("src")).toBe(CTD_THEME.logo);
    expect(container.querySelector(".portal-name strong")!.textContent).toBe("CTD");
    expect(screen.getByText("Portal do tutor")).toBeTruthy();
    expect(container.querySelector(".portal-tutor")!.textContent).toContain("Ana Souza");
    expect(container.querySelector(".portal-tutor .avatar")!.textContent).toBe("AS");
  });

  it("creche com logo própria usa a logo da loja", () => {
    const { container } = render(<PortalFrame slug="ctd" shop={{ ...creche, logoUrl: "https://img.exemplo.com/l.webp" }}>x</PortalFrame>);
    expect(container.querySelector<HTMLImageElement>(".portal-logo")!.src).toBe("https://img.exemplo.com/l.webp");
  });

  it("loja sem creche fica como hoje: sem tema, sem 'Portal do tutor' e sem avatar", () => {
    const { container } = render(<PortalFrame slug="pet" shop={{ name: "Pet Feliz", businessTypes: ["petshop"] }} tutorName="Ana Souza">x</PortalFrame>);
    expect(container.querySelector(".portal.creche")).toBeNull();
    expect(container.querySelector(".portal-tutor")).toBeNull();
    expect(container.textContent).not.toContain("Portal do tutor");
    expect(container.querySelector(".portal-mark")).not.toBeNull();
  });
});

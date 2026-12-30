import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: string[] = ["creche"];
let path = "/app/configuracoes/";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, plan: "pago", trialEndsAt: null, businessTypes: types, logoUrl: null, coverUrl: null, brandColor: null, brandBarColor: null, brandAccentColor: null, menuOverrides: null },
    },
    ready: true,
    restore: vi.fn(),
    logout: vi.fn(),
    can: () => true,
  }),
}));

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  clinicApi: { file: vi.fn(), addVaccination: vi.fn(), removeVaccination: vi.fn() },
  agendaApi: { get: vi.fn() },
  employeesApi: { list: vi.fn(async () => []) },
}));
import { AppShell } from "@/components/app/AppShell";
import { PetPortrait, portraitFor } from "@/components/design";
import { PetFile } from "@/components/clinic/PetFile";

afterEach(() => {
  cleanup();
  types = ["creche"];
  path = "/app/configuracoes/";
});

describe("PET-177: Gestão em menu lateral", () => {
  it("mostra os 4 grupos recolhíveis, só o atual aberto, sem segunda faixa", () => {
    const { container } = render(<AppShell>conteúdo</AppShell>);
    expect(container.querySelector(".sub-nav")).toBeNull();
    const menu = within(container.querySelector(".gestao-menu")!);
    for (const g of ["Dinheiro", "Equipe", "Serviços e pacotes", "A creche"]) {
      expect(menu.getByRole("button", { name: new RegExp(`^${g}`) })).toBeTruthy();
    }
    // Só o grupo da tela atual (Configurações → A creche) está aberto.
    expect(menu.getByRole("button", { name: /^A creche/ }).getAttribute("aria-expanded")).toBe("true");
    expect(menu.getByRole("button", { name: /^Dinheiro/ }).getAttribute("aria-expanded")).toBe("false");
    const visiveis = menu.getAllByRole("link").filter((a) => a.offsetParent !== null || true);
    expect(visiveis.length).toBeLessThanOrEqual(7);
    expect(menu.getByRole("link", { name: "Configurações" }).getAttribute("href")).toBe("/app/configuracoes");
    // Abrir outro grupo fecha o atual: no máximo um aberto.
    fireEvent.click(menu.getByRole("button", { name: /^Dinheiro/ }));
    expect(menu.getByRole("button", { name: /^Dinheiro/ }).getAttribute("aria-expanded")).toBe("true");
    expect(menu.getByRole("button", { name: /^A creche/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("os endereços das telas de Gestão não mudam", () => {
    path = "/app/financeiro/";
    const { container } = render(<AppShell>conteúdo</AppShell>);
    const menu = within(container.querySelector(".gestao-menu")!);
    expect(menu.getByRole("link", { name: "Financeiro" }).getAttribute("href")).toBe("/app/financeiro");
    expect(menu.getByRole("link", { name: "Relatórios" }).getAttribute("href")).toBe("/app/relatorios");
  });
});

describe("PET-177: ilustração por espécie e raça", () => {
  it("Amora (Spitz Alemão) é cão pequeno e Max (Labrador) é cão grande", () => {
    expect(portraitFor("amora", "cao", "Spitz Alemão").head).toBe("peludo");
    expect(portraitFor("amora", "cao", "Spitz Alemão").tamanho).toBe("pequeno");
    expect(portraitFor("max", "cao", "Labrador").head).toBe("caida");
    expect(portraitFor("max", "cao", "Labrador").tamanho).toBe("grande");
    const { container } = render(<PetPortrait name="Max" id="max" species="cao" breed="Labrador" size={40} />);
    expect(container.querySelector('svg[data-tamanho="grande"]')).toBeTruthy();
    cleanup();
    const { container: c2 } = render(<PetPortrait name="Amora" id="amora" species="cao" breed="Spitz Alemão" size={40} />);
    expect(c2.querySelector('svg[data-tamanho="pequeno"]')).toBeTruthy();
  });

  it("sem raça usa o genérico da própria espécie, nunca outra espécie", () => {
    expect(portraitFor("x", "cao").head).not.toBe("gato");
    expect(portraitFor("x", "gato").head).toBe("gato");
    expect(portraitFor("x", "cao", "SRD").head).not.toBe("gato");
    expect(portraitFor("x", "gato", "SRD").head).toBe("gato");
    const { container } = render(<PetPortrait name="SemRaça" id="sr" species="cao" size={40} />);
    expect(container.querySelector("svg.pet-portrait")).toBeTruthy();
    expect(container.querySelector('svg[data-kind="coelho"], svg[data-kind="pata"]')).toBeNull();
  });
});

describe("PET-177: Hoje no celular", () => {
  it("abaixo dos chips vem o quadro da etapa e Próximos dias fica depois, no fim", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src.indexOf('className="quadro-abas"')).toBeLessThan(src.indexOf('className="quadro"'));
    expect(src.indexOf('className="quadro"')).toBeLessThan(src.indexOf('className="quadro-baixo"'));
    expect(src).toContain("Próximos dias");
    const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");
    // No celular só a coluna ativa aparece: a etapa escolhida é o primeiro bloco após os chips.
    expect(css).toMatch(/@media \(max-width: 720px\) \{[\s\S]*?\.quadro \.quadro-col:not\(\.is-active\)/);
  });

  it("etiqueta de entrada em uma linha, com vírgula: Desde ontem, 21:28", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src).toContain("Desde ontem${p.arrivedAt ? `, ${p.arrivedAt}` : \"\"}");
    const css = readFileSync(join(process.cwd(), "src/styles/card-servico.css"), "utf8");
    expect(css).toMatch(/\.cs-aviso \{[^}]*white-space: nowrap;/);
  });
});
describe("PET-177: ficha sem pet", () => {
  it("/app/clinica/pet/ sem pet mostra estado neutro com botão Ver pets e sem faixa vermelha", () => {
    const { container } = render(<PetFile />);
    expect(screen.getByText("Nenhum pet selecionado")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver pets" }).getAttribute("href")).toBe("/app/clientes");
    expect(container.querySelector(".error")).toBeNull();
    expect(container.querySelector(".cr-error")).toBeNull();
  });
});

describe("PET-177 (revisão): menu, topo e Hoje", () => {
  const css = (n: string) => readFileSync(join(process.cwd(), "src/styles", n), "utf8");
  it("Gestão: o topo não estica e os grupos ficam empilhados no alto, sem rolagem no notebook", () => {
    const c = css("design.css");
    expect(c).toMatch(/\.shell\.gestao-route \{[^}]*grid-template-rows: auto minmax\(0, 1fr\);[^}]*align-content: start;/);
    expect(c).toMatch(/\.gestao-menu \{[^}]*align-content: start;[^}]*max-height: calc\(100svh - 76px\)/);
  });
  it("Hoje no celular: a lista da etapa Na porta fica visível quando a aba está ativa", () => {
    const src = readFileSync(join(process.cwd(), "src/components/creche/Quadro.tsx"), "utf8");
    expect(src).toContain('quadro-col quadro-porta${tab === "porta" ? " is-active" : ""}');
  });
  it("Hoje: Buscar vira só a lupa no celular e o notebook usa data curta numa linha", () => {
    const c = css("hoje-156.css");
    expect(c).toMatch(/\.quadro-busca-abrir \{[^}]*width: 44px/);
    expect(c).toMatch(/max-width: 1439px\) \{[\s\S]*\.quadro-data-long \{ display: none; \}[\s\S]*white-space: nowrap/);
  });
});

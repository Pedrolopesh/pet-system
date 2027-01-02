import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CrechePainel, Hoje, HojePet } from "@petsystem/contracts";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
const sessao = vi.hoisted(() => ({ tipos: ["creche", "hotel"] as string[], overrides: null as unknown }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina" }, shop: { name: "CTD", businessTypes: sessao.tipos, menuOverrides: sessao.overrides } },
    can: () => true,
  }),
}));
const api = vi.hoisted(() => ({ painel: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

import { FaixaDoDia } from "@/components/creche/FaixaDoDia";
import { baseLine, chegadaDe, chegouEm } from "@/components/creche/Quadro";
import HojePage from "@/app/app/hoje/page";
import { NAV, menuFor, visibleNav } from "@/lib/menu";

const raiz = process.cwd();
const fonte = (f: string) => readFileSync(join(raiz, "src", f), "utf8");

const painel = (over: Partial<CrechePainel> = {}): CrechePainel => ({
  today: "2027-01-02",
  daycare: { used: 4, limit: 20 },
  boarding: { used: 1, limit: 5 },
  transport: { available: true, pets: 2, seats: { used: 2, limit: 6 } },
  nextClosed: null,
  week: [],
  tasks: [{ id: "t1", title: "Vacina vencida", detail: "3 pets", action: "Ver vacinas", href: "/app/vacinas/" }],
  birthdays: [],
  ...over,
});

const hoje = (over: Partial<Hoje> = {}): Hoje =>
  ({
    today: "2027-01-02",
    slots: { used: 8, limit: 14 },
    boardingSlots: { used: 1, limit: 5 },
    nextDays: [],
    van: { pets: 4, seats: 6, names: [] },
    ...over,
  }) as Hoje;

afterEach(() => {
  cleanup();
  replace.mockReset();
  api.painel.mockReset();
  sessao.tipos = ["creche", "hotel"];
  sessao.overrides = null;
});

describe("PET-283: /app/ abre o quadro do Hoje com a faixa de números", () => {
  it("a faixa traz vagas, hotel, van e pendências, e os atalhos ficam a 1 clique", async () => {
    api.painel.mockResolvedValue(painel());
    render(<FaixaDoDia data={hoje()} />);
    const faixa = screen.getByRole("list", { name: "Números do dia" });
    expect(faixa.textContent).toContain("Creche");
    expect(faixa.textContent).toContain("6 livres");
    expect(faixa.textContent).toContain("Hotel");
    expect(faixa.textContent).toContain("Van");
    expect(faixa.textContent).toContain("4 pets");
    await waitFor(() => expect(faixa.textContent).toContain("Pendências1"));
    const hrefs = (n: string) => `${screen.getByRole("link", { name: new RegExp(n) }).getAttribute("href")}`.replace(/^(\/[^#]*[^/])$/, "$1/");
    expect(hrefs("Avisar tutores")).toBe("/app/avisos/");
    expect(hrefs("Calendário")).toBe("/app/calendario/");
    expect(hrefs("Ficha do pet")).toBe("/app/clientes/");
    expect(hrefs("Próximos 7 dias")).toBe("#q-prox");
    expect(await screen.findByText("Vacina vencida")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver vacinas" }).getAttribute("href")).toBe("/app/vacinas");
  });

  it("creche sem hotel e sem van não mostra o número nem o bloco deles", async () => {
    api.painel.mockResolvedValue(painel({ transport: { available: false, pets: 0, seats: { used: 0, limit: null } }, tasks: [] }));
    render(<FaixaDoDia data={hoje({ van: null, nextDays: [{ day: "2027-01-02", services: ["creche", "banho"] } as Hoje["nextDays"][number]] })} />);
    await waitFor(() => expect(screen.getByRole("list", { name: "Números do dia" }).textContent).toContain("Pendências0"));
    const txt = screen.getByRole("list", { name: "Números do dia" }).textContent ?? "";
    expect(txt).not.toContain("Hotel");
    expect(txt).not.toContain("Van");
  });

  it("van com 0 lugares cadastrados e sem pets no dia não aparece", async () => {
    api.painel.mockResolvedValue(painel({ transport: { available: false, pets: 0, seats: { used: 0, limit: 0 } }, tasks: [] }));
    render(<FaixaDoDia data={hoje({ van: null })} />);
    await waitFor(() => expect(screen.getByRole("list", { name: "Números do dia" }).textContent).toContain("Pendências0"));
    expect(screen.getByRole("list", { name: "Números do dia" }).textContent).not.toContain("Van");
  });

  it("van cadastrada que não roda hoje mostra 'Não roda'", async () => {
    api.painel.mockResolvedValue(painel({ transport: { available: false, pets: 0, seats: { used: 0, limit: 6 } }, tasks: [] }));
    render(<FaixaDoDia data={hoje({ van: null })} />);
    expect(await screen.findByText("Não roda")).toBeTruthy();
  });

  it("os aniversários do dia continuam na tela, só quando existem", async () => {
    api.painel.mockResolvedValue(painel({ birthdays: ["Rex", "Mel"] }));
    const { unmount } = render(<FaixaDoDia data={hoje()} />);
    expect(await screen.findByText(/Hoje: 2 pets fazem aniversário\. Rex, Mel\./)).toBeTruthy();
    unmount();
    api.painel.mockResolvedValue(painel({ birthdays: [] }));
    render(<FaixaDoDia data={hoje()} />);
    await waitFor(() => expect(screen.getByRole("list", { name: "Números do dia" }).textContent).toContain("Pendências1"));
    expect(screen.queryByText(/aniversário/)).toBeNull();
  });

  it("atalho de área desligada pelo dono some", () => {
    api.painel.mockResolvedValue(painel());
    sessao.overrides = { calendario: false, avisos: false };
    render(<FaixaDoDia data={hoje()} />);
    expect(screen.queryByRole("link", { name: /Calendário/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Avisar tutores/ })).toBeNull();
  });

  it("falha ao carregar as pendências não derruba a faixa", async () => {
    api.painel.mockRejectedValue(new Error("falhou"));
    render(<FaixaDoDia data={hoje()} />);
    expect(screen.getByRole("list", { name: "Números do dia" })).toBeTruthy();
  });

  it("a página raiz é o quadro do Hoje e usa a faixa", () => {
    expect(fonte("app/app/page.tsx")).toMatch(/<HojeCreche faixa=\{\(data\) => <FaixaDoDia data=\{data\} \/>\} \/>/);
    expect(() => fonte("components/creche/PainelCreche.tsx")).toThrow();
  });
});

describe("PET-283: /app/hoje/ redireciona para /app/ sem tela intermediária", () => {
  it("troca o endereço uma vez e não desenha nada", () => {
    const { container } = render(<HojePage />);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(expect.stringMatching(/^\/app\//));
    expect(container.innerHTML).toBe("");
  });

  it("nenhum link do app aponta mais para /app/hoje/", () => {
    for (const f of ["components/creche/FichaPet.tsx", "app/app/produtos/page.tsx", "app/app/vendas/page.tsx", "lib/menu.ts", "components/app/AppShell.tsx"])
      expect(fonte(f)).not.toContain("/app/hoje/");
  });
});

describe("PET-283: cada rota tem um nome único no menu", () => {
  const can = () => true;
  it("na creche, o '/app/' se chama Hoje e não existe item Painel", () => {
    const itens = visibleNav(["creche"], can);
    expect(itens.find((i) => i.href === "/app/")?.label).toBe("Hoje");
    expect(itens.some((i) => i.label === "Painel")).toBe(false);
    expect(NAV.some((i) => i.href === "/app/hoje/")).toBe(false);
  });

  it("sem creche o Painel continua com o nome dele", () => {
    expect(visibleNav(["petshop"], can).find((i) => i.href === "/app/")?.label).toBe("Painel");
  });

  it("nenhum nome se repete entre os itens do menu da creche", () => {
    const m = menuFor(["creche"], can);
    const nomes = [...m.top, ...m.groups.flatMap((g) => g.items)].map((i) => i.label);
    expect(new Set(nomes).size).toBe(nomes.length);
  });

  it("o menu lateral do AppShell leva o Hoje ao /app/ e tira o Painel do Mais na creche", () => {
    const s = fonte("components/app/AppShell.tsx");
    expect(s).toMatch(/hoje: "\/app\/",/);
    expect(s).toMatch(/const painel = menu\.creche \? undefined/);
  });
});

describe("PET-283: a hora de chegada vem só de Appointment.arrivedAt", () => {
  const pet = (arrivedAt: string | null) => ({ arrivedAt, time: "09:00", vaccine: { state: "em_dia" }, termSignedOn: "2027-01-01" }) as unknown as HojePet;

  it("com entrada registrada, todos os pontos mostram a mesma hora", () => {
    const p = pet("09:12");
    expect(chegadaDe(p)).toBe("09:12");
    expect(chegouEm(p)).toBe("chegou 09:12");
    expect(baseLine(p, "casa")).toBe("chegou 09:12");
  });

  it("sem entrada registrada, a hora combinada nunca vira 'chegou'", () => {
    const p = pet(null);
    expect(chegadaDe(p)).toBeNull();
    expect(chegouEm(p)).not.toContain("09:00");
    expect(baseLine(p, "casa")).not.toContain("09:00");
  });

  it("o quadro e a planta não misturam arrivedAt com a hora combinada", () => {
    for (const f of ["components/creche/Quadro.tsx", "components/creche/Planta.tsx"]) expect(fonte(f)).not.toMatch(/arrivedAt \?\? [a-z]+\.time/);
  });
});

describe("PET-283: cor da marca vem do tema", () => {
  it("a faixa usa só tokens, sem cor fixa", () => {
    const css = fonte("styles/faixa-dia.css");
    expect(css).toContain("var(--brand)");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

import type { Shop } from "@petsystem/contracts";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let types: Shop["businessTypes"] = ["creche"];
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina Costa", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: types } },
    can: () => true,
  }),
}));
vi.mock("@/lib/api", () => ({
  salesApi: { list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 15 })) },
}));
vi.mock("@/components/app/AgendaBoard", () => ({ AgendaBoard: () => <div>agenda</div> }));
vi.mock("@/components/app/ClientsBoard", () => ({ ClientsBoard: () => <div>clientes</div> }));
vi.mock("@/components/app/ProductsBoard", () => ({ ProductsBoard: () => <div>produtos</div> }));

import AgendaPage from "@/app/app/agenda/page";
import ClientsPage from "@/app/app/clientes/page";
import ProductsPage from "@/app/app/produtos/page";
import SalesPage from "@/app/app/vendas/page";
import { PageHeader } from "@/components/app/PageHeader";
import { layoutFor } from "@/lib/theme";

afterEach(cleanup);

const PAGES = [
  ["Agenda", AgendaPage],
  ["Clientes e pets", ClientsPage],
  ["Produtos e serviços", ProductsPage],
  ["Vendas", SalesPage],
] as const;

describe("escolha do layout por tipo de negócio", () => {
  it("só loja com creche usa o layout novo", () => {
    expect(layoutFor(["creche"])).toBe("creche");
    expect(layoutFor(["petshop", "creche"])).toBe("creche");
    expect(layoutFor(["petshop"])).toBe("padrao");
    expect(layoutFor(["clinica"])).toBe("padrao");
    expect(layoutFor(undefined)).toBe("padrao");
  });

  it("creche: cabeçalho com título e subtítulo nas telas", async () => {
    types = ["creche"];
    // Clientes e pets vira "Pets e tutores" na creche (tela própria, com testes próprios).
    for (const [title, Page] of PAGES.filter(([t]) => t !== "Clientes e pets")) {
      const { container, unmount } = render(<Page />);
      expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
      expect(container.querySelector(".page-head p")?.textContent).toBeTruthy();
      unmount();
    }
  });

  it.each([
    ["pet shop", ["petshop"]],
    ["clínica", ["clinica"]],
  ] as const)("%s: telas sem o cabeçalho novo", async (_name, t) => {
    types = [...t];
    for (const [, Page] of PAGES) {
      const { container, unmount } = render(<Page />);
      await screen.findByText(/agenda|clientes|produtos|Nenhuma venda|Período/i).catch(() => undefined);
      expect(container.querySelector(".page-head")).toBeNull();
      unmount();
    }
  });

  it("o cabeçalho mostra as ações da tela só na creche", () => {
    types = ["creche"];
    render(
      <PageHeader title="Painel" subtitle="Hoje">
        <button>Abrir agenda</button>
      </PageHeader>,
    );
    expect(screen.getByRole("button", { name: "Abrir agenda" })).toBeTruthy();
    cleanup();
    types = ["petshop"];
    render(
      <PageHeader title="Painel" subtitle="Hoje">
        <button>Abrir agenda</button>
      </PageHeader>,
    );
    expect(screen.queryByRole("button", { name: "Abrir agenda" })).toBeNull();
  });
});

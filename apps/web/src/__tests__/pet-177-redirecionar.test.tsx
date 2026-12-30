import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let types: string[] = ["creche"];
let overrides: Record<string, boolean> | null = null;
const replace = vi.fn();
const list = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: types, menuOverrides: overrides } },
    can: () => true,
  }),
}));
vi.mock("@/lib/api", () => ({ salesApi: { list: (...a: unknown[]) => list(...a) } }));
vi.mock("@/components/app/ProductsBoard", () => ({ ProductsBoard: () => <div>Lista de produtos</div> }));

import SalesPage from "@/app/app/vendas/page";
import ProdutosPage from "@/app/app/produtos/page";

const SUBTITULO = "Nenhuma venda no período";

beforeEach(() => {
  list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 15 });
});
afterEach(() => {
  cleanup();
  replace.mockClear();
  list.mockReset();
  types = ["creche"];
  overrides = null;
});

describe("PET-177: Vendas e Produtos em loja só de creche", () => {
  it("Vendas manda para Hoje e não busca vendas", async () => {
    render(<SalesPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/hoje/"));
    expect(list).not.toHaveBeenCalled();
    expect(screen.queryByText(SUBTITULO)).toBeNull();
    expect(screen.queryByRole("group", { name: "Período" })).toBeNull();
  });

  it("Produtos manda para Hoje e não mostra a lista", async () => {
    render(<ProdutosPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/hoje/"));
    expect(screen.queryByText("Lista de produtos")).toBeNull();
  });

  it("pet shop vê as duas telas, sem redirecionar", async () => {
    types = ["petshop"];
    const a = render(<SalesPage />);
    expect(await screen.findByText(SUBTITULO)).toBeTruthy();
    await waitFor(() => expect(list).toHaveBeenCalled());
    a.unmount();
    render(<ProdutosPage />);
    expect(await screen.findByText("Lista de produtos")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("creche com Vendas e Produtos ligadas pelo dono também vê as telas", async () => {
    overrides = { vendas: true, produtos: true };
    render(<SalesPage />);
    expect(await screen.findByText(SUBTITULO)).toBeTruthy();
    cleanup();
    render(<ProdutosPage />);
    expect(await screen.findByText("Lista de produtos")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});

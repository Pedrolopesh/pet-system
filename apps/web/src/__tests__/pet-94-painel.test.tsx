import type { Shop } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { contrast } from "@/lib/theme";

let types: Shop["businessTypes"] = ["petshop"];
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina Costa", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: types } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => []) },
  notesApi: { list: vi.fn(async () => []), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  noticesApi: { list: vi.fn(async () => []), send: vi.fn() },
  reportsApi: { dashboard: vi.fn(async () => null) },
  clinicApi: { due: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  employeesApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  salesApi: { list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 15 })) },
}));

import DashboardPage from "@/app/app/page";

afterEach(cleanup);

describe("PET-94 painel /app/", () => {
  it("o campo do aviso ocupa linha própria e prioridade e botão ficam na linha de baixo", () => {
    render(<DashboardPage />);
    const input = screen.getByLabelText("Novo aviso");
    expect(input.getAttribute("placeholder")).toBe("Ex.: ligar para o fornecedor");
    const form = input.closest("form");
    expect(form?.className).toContain("add-note");
    // o campo é filho direto do formulário (largura toda do cartão); a linha de baixo traz a
    // prioridade com rótulo visível e o botão nomeado "+ Aviso".
    expect(form?.firstElementChild).toBe(input);
    const row = form?.querySelector(".add-note-row");
    expect(row).toBeTruthy();
    expect(row?.querySelector(".add-note-priority span")?.textContent).toBe("Prioridade");
    expect(row?.querySelector("button")?.textContent).toBe("+ Aviso");
  });

  it("o CSS do painel corta texto com reticências e dá 44 px só a ele", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /\.dash \.next-list \.who strong,\s*\.dash \.next-list \.who small \{[^}]*text-overflow: ellipsis;/,
    );
    // o painel não achata mais o formulário do aviso em três colunas numa linha só
    expect(css).not.toMatch(/\.dash \.add-note \{[^}]*1fr auto auto/);
    expect(css).toMatch(/\.dash \.icon-btn \{\s*min-width: 44px;\s*min-height: 44px;\s*\}/);
    expect(css).toMatch(
      /\.dash \.btn\.sm,\s*\.dash \.chip,\s*\.dash \.select\.sm,\s*\.dash \.segmented button \{\s*min-height: 44px;\s*\}/,
    );
    // caixa e clientes seguem com os tamanhos de antes
    expect(css).not.toMatch(/\n\.icon-btn \{[^}]*min-height: 44px/);
  });

  it("todo texto do cartão de próximos atendimentos tem contraste de 4,5:1 com o fundo", () => {
    const base = readFileSync(join(process.cwd(), "src/styles/base.css"), "utf8");
    const token = (name: string): string => base.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))?.[1] ?? "";
    const surface = token("--surface");
    const mist = token("--brand-mist");
    const muted = token("--muted");
    const deep = token("--brand-deep");
    expect(contrast(muted, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, mist)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, "#f1edf3")).toBeGreaterThanOrEqual(4.5); // badge gray
    expect(contrast(deep, mist)).toBeGreaterThanOrEqual(4.5); // hora do atendimento
  });
});

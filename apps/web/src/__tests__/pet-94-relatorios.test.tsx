import type { Report } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche", "petshop"] } }, can: () => true }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const REPORT: Report = {
  days: 30,
  from: "2026-11-19",
  to: "2026-12-19",
  revenue: 100_000,
  sales: 10,
  averageTicket: 10_000,
  grossProfit: 40_000,
  revenueChange: null,
  byDay: [{ day: "2026-12-18", revenue: 10_000, sales: 1 }],
  topProducts: [{ productId: "p1", name: "Banho", qty: 3, revenue: 30_000 }],
  byCategory: [{ category: "higiene", revenue: 30_000 }],
  byPayment: [{ payment: "pix", revenue: 60_000, sales: 6 }],
  byEmployee: [{ employeeId: "e1", name: "Ana", revenue: 50_000, sales: 5 }],
};
vi.mock("@/lib/api", () => ({
  reportsApi: { report: vi.fn(async () => REPORT), dashboard: vi.fn(async () => null) },
}));

import ReportsPage from "@/app/app/relatorios/page";

afterEach(cleanup);

describe("PET-94 relatórios /app/relatorios/", () => {
  it("mostra uma seção por vez nas abas resumo, dia, serviços e pagamentos", async () => {
    render(<ReportsPage />);
    // resumo: os números aparecem e as outras seções não
    expect(await screen.findByText("Receita")).toBeTruthy();
    expect(screen.queryByText("Receita por dia", { selector: "h3" })).toBeNull();
    expect(screen.queryByText("O que mais vendeu", { selector: "h3" })).toBeNull();
    expect(screen.queryByText("Formas de pagamento", { selector: "h3" })).toBeNull();
    // aba serviços
    fireEvent.click(screen.getByRole("tab", { name: "Serviços" }));
    expect(screen.getByText("O que mais vendeu", { selector: "h3" })).toBeTruthy();
    expect(screen.queryByText("Receita")).toBeNull();
    // aba pagamentos
    fireEvent.click(screen.getByRole("tab", { name: "Pagamentos" }));
    expect(screen.getByText("Formas de pagamento", { selector: "h3" })).toBeTruthy();
    expect(screen.getByText("Por categoria", { selector: "h3" })).toBeTruthy();
    expect(screen.queryByText("O que mais vendeu", { selector: "h3" })).toBeNull();
    // aba receita por dia
    fireEvent.click(screen.getByRole("tab", { name: "Receita por dia" }));
    expect(screen.getByText("Receita por dia", { selector: "h3" })).toBeTruthy();
    expect(screen.queryByText("Formas de pagamento", { selector: "h3" })).toBeNull();
  });

  it("Exportar CSV é o único botão primário do cabeçalho e as abas têm 44 px", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.reports \.tabs button \{\s*min-height: 44px;/);
    render(<ReportsPage />);
    const toolbar = screen.getByRole("group", { name: "Período" }).closest(".toolbar")!;
    const primaries = Array.from(toolbar.querySelectorAll("button.btn, a.btn")).filter(
      (b) => !b.className.includes("ghost") && !b.className.includes("quiet"),
    );
    expect(primaries.length).toBe(1);
    expect(primaries[0]?.textContent).toContain("Exportar CSV");
  });
});
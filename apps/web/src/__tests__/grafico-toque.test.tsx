import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BarChart } from "@/components/BarChart";

afterEach(cleanup);
const points = Array.from({ length: 30 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, "0")}`, revenue: (i + 1) * 100, sales: i + 1 }));

describe("Gráfico de receita no celular", () => {
  it("tocar em qualquer ponto da área escolhe o dia daquela posição", () => {
    render(<BarChart points={points} />);
    const area = screen.getByRole("img");
    area.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;
    // jsdom não tem PointerEvent com clientX: o MouseEvent com o mesmo tipo leva a posição.
    fireEvent(area, new MouseEvent("pointerdown", { bubbles: true, clientX: 125 }));
    expect(document.querySelector(".chart .tip")?.textContent).toContain("13 vendas");
  });
});

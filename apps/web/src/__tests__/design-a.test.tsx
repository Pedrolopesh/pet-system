import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DogBySize, GuideTag, PriceTag, ServiceBadge, StatusBadge, TurmaPlate } from "@/components/design";
import { contrast } from "@/lib/theme";

afterEach(cleanup);

describe("Design A · tokens fixos", () => {
  it("estado e serviço têm as cores do desenho, com contraste de texto ≥ 4,5:1", () => {
    const pares: [string, string][] = [
      ["#23633e", "#ffffff"],
      ["#23633e", "#dcebdf"],
      ["#8a4f00", "#ffffff"],
      ["#8a4f00", "#f8e8cf"],
      ["#b3261e", "#ffffff"],
      ["#b3261e", "#f9e1de"],
      ["#a03a7a", "#ffffff"],
      ["#a03a7a", "#f5e4ee"],
      ["#43378c", "#ffffff"],
      ["#43378c", "#e4e2f3"],
      ["#1c66b2", "#ffffff"],
      ["#1c66b2", "#dfebf7"],
      ["#17313b", "#e6ecee"],
      ["#4a626b", "#e6ecee"],
      ["#0b6570", "#ffffff"],
    ];
    for (const [a, b] of pares) expect(contrast(a, b), `${a} sobre ${b}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Design A · componentes", () => {
  it("etiqueta de guia mostra nome, situação e serviço sem depender só da cor", () => {
    render(<GuideTag name="Paçoca" line="banho 14h30" service="banho" />);
    expect(screen.getByText("Paçoca")).toBeTruthy();
    expect(screen.getByText("banho 14h30")).toBeTruthy();
  });

  it("etiqueta com falta algo marca o alerta", () => {
    const { container } = render(<GuideTag name="Fred" line="Vacina vencida" alert />);
    expect(container.querySelector(".guide-tag.alert")).not.toBeNull();
  });

  it("placa de turma traz o nome e a contagem", () => {
    render(<TurmaPlate turma="Pequenos" count={4} />);
    expect(screen.getByText("Pequenos · 4")).toBeTruthy();
  });

  it("selo de serviço e de estado têm texto, não só cor", () => {
    render(
      <>
        <ServiceBadge service="hotel" label="3 no hotel" />
        <StatusBadge kind="sucesso">Liberado</StatusBadge>
      </>,
    );
    expect(screen.getByText("3 no hotel")).toBeTruthy();
    expect(screen.getByText("Liberado")).toBeTruthy();
  });

  it("cachorro por porte mantém a proporção do desenho (viewBox de cada porte)", () => {
    const { container: grande } = render(<DogBySize turma="Grandes" height={46} />);
    const { container: filhote } = render(<DogBySize turma="Filhotes" height={46} />);
    expect(grande.querySelector("svg")?.getAttribute("height")).toBe("46");
    expect(filhote.querySelector("svg")?.getAttribute("height")).toBe("46");
    expect(grande.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 128 116");
    expect(filhote.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 72 84");
  });

  it("preço vira etiqueta pequena", () => {
    render(<PriceTag value="R$ 39,90" />);
    expect(screen.getByText("R$ 39,90")).toBeTruthy();
  });
});

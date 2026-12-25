import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PetPortrait, portraitFor } from "@/components/design";

afterEach(cleanup);

const HEADS = ["caida", "empe", "peludo", "bulldog", "gato"];
const mix = (i: number) => (i * 2654435761) >>> 0;

describe("PET-127: retratos sempre com cabeça", () => {
  it("qualquer id cai num tipo de cabeça conhecido (nunca fora da lista)", () => {
    const ids = [
      "Paçoca",
      "Max",
      "Bento",
      "Jade",
      "zzzzzzzzzzzzzzzzzzzzzzzz",
      "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "ffffffff-ffff-ffff-ffff-ffffffffffff",
      ...Array.from({ length: 400 }, (_, i) => `pet-${i}-${mix(i)}-uuid-${mix(i + 1)}`),
    ];
    for (const id of ids) expect(HEADS).toContain(portraitFor(id).head);
    expect(portraitFor("qualquer", "gato").head).toBe("gato");
  });

  it("todo retrato desenha corpo, cabeça, olhos e focinho", () => {
    for (let i = 0; i < 300; i++) {
      const { container } = render(<PetPortrait name="Pet" id={`id-${i}-${mix(i)}`} />);
      const shapes = container.querySelectorAll("svg > path[fill], svg > ellipse, svg > g > ellipse");
      // Sem cabeça sobram só corpo, olhos e focinho (5 formas); com cabeça passa disso.
      expect(shapes.length).toBeGreaterThanOrEqual(8);
      const head = container.querySelector(
        'path[d^="M15 22"], path[d^="M13 20"], path[d^="M9 23"], path[d^="M12 24"], ellipse[cx="30"][cy="24"]',
      );
      expect(head).toBeTruthy();
      cleanup();
    }
  });

  it("nenhuma forma do retrato tem a cor do fundo, claro ou escuro", () => {
    for (const fundo of ["#ffffff", "#1c1917"]) {
      const { container } = render(
        <div style={{ background: fundo }}>
          <PetPortrait name="Max" id="max" />
        </div>,
      );
      const fills = [...container.querySelectorAll("svg > path[fill]")].map((n) => n.getAttribute("fill")?.toLowerCase());
      expect(fills.every((f) => f !== fundo)).toBe(true);
      cleanup();
    }
  });
});

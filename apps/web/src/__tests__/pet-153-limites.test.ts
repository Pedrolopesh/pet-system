import type { HojePet } from "@petsystem/contracts";
import { describe, expect, it } from "vitest";
import { baseLine } from "@/components/creche/Quadro";
import { parseLimit } from "@/lib/limit";

describe("limite de vagas (PET-153)", () => {
  it("número vira número; vazio é 'sem limite'; texto não vira 0", () => {
    expect(parseLimit("20", "Vagas")).toEqual({ ok: true, value: 20 });
    expect(parseLimit("  ", "Vagas")).toEqual({ ok: true, value: null });
    const bad = parseLimit("abc", "Vagas de hotel");
    expect(bad.ok).toBe(false);
    expect(bad.ok ? "" : bad.message).toMatch(/Vagas de hotel: digite só o número/);
    expect(parseLimit("-3", "Vagas").ok).toBe(false);
    expect(parseLimit("2,5", "Vagas").ok).toBe(false);
  });
});

describe("virada do dia no quadro (PET-153)", () => {
  const pet = { carriedOver: true, arrivedAt: "14:34", vaccine: { state: "em_dia" }, termSignedOn: "2026-01-01" } as HojePet;
  it("quem entrou ontem e não saiu segue na casa com o aviso", () => {
    expect(baseLine(pet, "casa")).toBe("Entrou ontem 14:34 · falta a saída");
  });
  it("quem entrou hoje mostra o horário normal", () => {
    expect(baseLine({ ...pet, carriedOver: false }, "casa")).toBe("chegou 14:34");
  });
});

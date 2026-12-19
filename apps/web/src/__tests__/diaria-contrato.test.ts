import { APPOINTMENT_STATUSES, DIARIA_CONTADA } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CONTRATO = join(process.cwd(), "..", "..", "packages", "contracts", "src", "agenda.ts");

describe("DIARIA_CONTADA (PET-61)", () => {
  it("traz os quatro status que contam como diária confirmada", () => {
    expect([...DIARIA_CONTADA]).toEqual(["confirmado", "em_atendimento", "pronto", "concluido"]);
    for (const s of DIARIA_CONTADA) expect(APPOINTMENT_STATUSES).toContain(s);
    // o que não conta: ainda agendado e quem já foi embora
    for (const fora of ["agendado", "cancelado", "faltou"]) expect(DIARIA_CONTADA).not.toContain(fora);
  });

  it("existe uma vez só, no contrato", () => {
    const contrato = readFileSync(CONTRATO, "utf8");
    expect(contrato.match(/export const DIARIA_CONTADA/g)).toHaveLength(1);
    // ninguém copia a lista para outro lugar: o painel e a agenda leem do contrato
    expect(readFileSync(join(process.cwd(), "src/app/app/page.tsx"), "utf8")).not.toMatch(/DIARIA_CONTADA/);
  });
});
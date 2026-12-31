import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");

describe("PET-213 · ajustes da revisão de experiência", () => {
  it("Atendimento: o e-mail do topo da conversa fica em segunda linha, abaixo do nome", () => {
    expect(ler("styles/app.css")).toMatch(/\.support-thread-head > div \{ display: grid;/);
  });

  it("Ficha aberta: uma vacina por linha, com etiqueta de estado e espaço entre ícone e texto", () => {
    const src = ler("components/creche/PetsTutores.tsx");
    expect(src).not.toContain('.join("; ")');
    expect(src).toContain("pet-aberta-vacina");
    const css = ler("styles/design.css");
    expect(css).toMatch(/\.pet-aberta p\.pet-aberta-etiqueta \{[^}]*gap: 6px;/);
    expect(css).toMatch(/\.pet-aberta-vacina \.cr-pill[^{]*\{[^}]*gap: 6px;/);
  });

  it("Hoje: a rota fica só na subaba; o cabeçalho do quadro tem só o diário", () => {
    const hoje = ler("components/creche/Hoje.tsx");
    expect(hoje).not.toContain('href="/app/rota/"');
    expect(hoje).toContain("Escrever no diário");
  });
});

import { describe, expect, it } from "vitest";
import { NAV, porAssunto, visibleNav } from "@/lib/menu";

const todos = visibleNav(["creche"], () => true);
const em = (hrefs: string[]) => todos.filter((i) => hrefs.includes(i.href));

describe("PET-121 · Gestão por assunto e ícones que não se confundem", () => {
  it("Gestão separa Dinheiro, Equipe e A creche", () => {
    const gestao = em(["/app/financeiro/", "/app/equipe/", "/app/permissoes/", "/app/marca/", "/app/configuracoes/"]);
    const grupos = porAssunto("gestao", gestao);
    expect(grupos.map((g) => g.title)).toEqual(["Dinheiro", "Equipe", "A creche"]);
    expect(grupos[1]!.items.map((i) => i.label)).toEqual(["Permissões", "Equipe"]);
  });

  it("com um assunto só, ou em outro destino, não há cabeçalho", () => {
    expect(porAssunto("gestao", em(["/app/configuracoes/"]))).toEqual([{ title: null, items: em(["/app/configuracoes/"]) }]);
    expect(porAssunto("reservas", em(["/app/vagas/"]))[0]!.title).toBeNull();
  });

  it("as telas de Reservas têm ícones diferentes entre si e diferentes de Agenda", () => {
    const icone = (h: string) => NAV.find((n) => n.href === h)!.icon;
    const reservas = ["/app/vagas/", "/app/pedidos/", "/app/calendario/", "/app/vagas-por-dia/", "/app/servicos/", "/app/pacotes-e-transporte/", "/app/pacotes/"].map(icone);
    expect(new Set(reservas).size).toBe(reservas.length);
    expect(reservas).not.toContain(icone("/app/agenda/"));
    expect(icone("/app/agenda/")).toBe("clock");
    expect(icone("/app/vagas/")).toBe("reservas");
  });
});

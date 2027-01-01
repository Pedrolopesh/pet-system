import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Configurações · remover acesso", () => {
  const page = readFileSync(join(process.cwd(), "src/app/app/configuracoes/page.tsx"), "utf8");
  it("a lixeira só abre a confirmação; remover acontece no botão da janela", () => {
    expect(page).toContain("onClick={() => setRemoving({ id: m.id, name: m.name })}");
    expect(page.match(/accountApi\.removeMember/g)).toHaveLength(1);
    expect(page.indexOf("accountApi.removeMember")).toBeGreaterThan(page.indexOf('title="Remover acesso"'));
  });
});

import { act, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/http";
import { friendly } from "@/lib/messages";
import { fold, matches } from "@/lib/search";
import { ToastProvider, useToast } from "@/lib/toast";

const lerSrc = (arquivo: string) => readFileSync(join(process.cwd(), "src", arquivo), "utf8");
const designCss = lerSrc("styles/design.css");
const appCss = lerSrc("styles/app.css");
const crecheCss = lerSrc("styles/creche.css");

describe("PET-139: caixa no celular", () => {
  it("a barra do carrinho fica acima do menu de baixo, no celular e a 768 px", () => {
    const bloco = designCss.slice(designCss.indexOf("PET-139: no celular e a 768 px"));
    expect(bloco).toContain("@media (max-width: 960px)");
    expect(bloco).toMatch(/\.cart \{\s*bottom: calc\(72px \+ env\(safe-area-inset-bottom, 0px\)\);\s*z-index: 30;/);
  });

  it("pacote e plano pedem o pet e a mensagem diz o que falta", () => {
    const pos = lerSrc("components/app/PosBoard.tsx");
    expect(pos).toContain("Pet que vai usar o pacote ou o plano");
    expect(pos).toContain("Pacote e plano precisam do cliente. Escolha o cliente da venda.");
    expect(pos).toContain("Escolha o pet que vai usar o pacote ou o plano.");
    expect(pos).toContain("petId: hasPackage ? petId : null");
    expect(pos).not.toContain('"Confira o desconto."');
  });
});

describe("PET-139: mensagens em português comum", () => {
  const erro = (issues: { path: string; message: string }[]) =>
    friendly(new ApiError(400, "VALIDATION_ERROR", "Dados inválidos", { issues }));

  it("nenhum nome técnico de campo aparece", () => {
    const texto = erro([
      { path: "title", message: "Invalid input: expected string, received undefined" },
      { path: "endDay", message: "Invalid input" },
    ]);
    expect(texto).toBe("Confira os campos: Título, Até.");
    for (const tecnico of ["title", "endDay", "name"]) expect(texto).not.toContain(tecnico);
    expect(erro([{ path: "name", message: "Too small: expected string to have >=1 characters" }])).toBe(
      "Confira o campo: Nome.",
    );
  });

  it("usa a frase em português do contrato quando existe", () => {
    expect(erro([{ path: "price", message: "Informe o preço, por exemplo 80,00" }])).toBe(
      "Informe o preço, por exemplo 80,00.",
    );
  });

  it("campo desconhecido não vaza o nome técnico", () => {
    expect(erro([{ path: "xyzField", message: "Invalid input" }])).not.toContain("xyzField");
  });
});

describe("PET-139: buscas ignoram acento", () => {
  it("pacoca acha Paçoca, nos dois sentidos", () => {
    expect(fold("Paçoca")).toBe("pacoca");
    expect(matches("Paçoca", "pacoca")).toBe(true);
    expect(matches("Pacoca", "PAÇOCA")).toBe(true);
    expect(matches("Vermífugo", "vermifugo")).toBe(true);
    expect(matches("Chico", "pacoca")).toBe(false);
  });
});

describe("PET-139: erro dentro da gaveta", () => {
  it("o erro aparece dentro do <dialog> aberto, não atrás dele", () => {
    function Botao() {
      const toast = useToast();
      return <button onClick={() => toast("Informe o preço, por exemplo 80,00.", "error")}>Salvar</button>;
    }
    render(
      <ToastProvider>
        <dialog open aria-label="Novo serviço">
          <Botao />
        </dialog>
      </ToastProvider>,
    );
    act(() => screen.getByText("Salvar").click());
    const aviso = screen.getByRole("alert");
    expect(aviso.textContent).toContain("Informe o preço");
    expect(aviso.closest("dialog")).not.toBeNull();
  });
});

describe("PET-139: portal, reservas e agendamento", () => {
  it("botões claros do topo escuro não deixam o texto branco no conteúdo", () => {
    expect(appCss).not.toMatch(/^\.portal\.creche \.btn\.quiet \{/m);
    expect(appCss).not.toMatch(/^\.portal\.creche \.btn\.ghost \{/m);
    expect(appCss).toMatch(/^\.portal\.creche \.portal-top \.btn\.ghost \{/m);
    expect(crecheCss).toMatch(/\.tq-tabs button\.on \{ background: var\(--brand\); color: var\(--on-brand/);
    expect(crecheCss).toMatch(/\.cr-chip\.on \{ background: var\(--brand\); color: var\(--on-brand/);
  });

  it("as abas do portal quebram linha e a aba Avisos mostra os avisos ou o estado vazio", () => {
    expect(crecheCss).toMatch(/\.tutor-home > \.segmented \{ display: flex; flex-wrap: wrap;/);
    const area = lerSrc("components/portal/TutorArea.tsx");
    expect(area).toContain('tab === "avisos"');
    expect(area).toContain("Nenhum aviso por enquanto");
  });

  it("depois de trocar de e-mail o pet escolhido é refeito e o erro não volta um passo", () => {
    const fluxo = lerSrc("components/portal/BookingFlow.tsx");
    expect(fluxo).toContain('setMe(null), setPetId(""), setStep(3)');
    expect(fluxo).toContain("data.pets.some((x) => x.id === p)");
    expect(fluxo).toContain('e.code === "SLOT_TAKEN"');
  });

  it("creche sem serviço diz que não recebe pedidos online e como falar com ela", () => {
    const reservas = lerSrc("components/portal/TutorReservas.tsx");
    expect(reservas).toContain("ainda não recebe pedidos de reserva pelo app");
    expect(reservas).toContain("Falar com a creche");
    expect(reservas).toContain("!options.daycare && !options.half && !options.hotel");
  });
});

describe("PET-139: revisão de experiência", () => {
  it("o aviso de alergia não repete a palavra", async () => {
    const { allergyText } = await import("@/components/creche/Quadro");
    expect(allergyText("Alergia a frango (dermatite).")).toBe("frango (dermatite).");
    expect(allergyText("Alergia: dipirona")).toBe("dipirona");
    expect(allergyText("Frango")).toBe("Frango");
    expect(allergyText("Alergia")).toBe("Alergia");
  });

  it("Hoje: Na porta fica depois de A caminho, o termo tem botão contornado e o porte só agrupa com 2 pets", () => {
    const q = lerSrc("components/creche/Quadro.tsx");
    expect(q.indexOf('title: "Na porta"')).toBeGreaterThan(q.indexOf("...cols.slice(0, 1)"));
    expect(q.indexOf('title: "Na porta"')).toBeLessThan(q.indexOf("...cols.slice(1)"));
    expect(q).toContain('className="btn ghost sm quadro-termo-abrir"');
    expect(q).toContain("g.items.length >= 2");
  });

  it("Diário desligado tem um só botão Novo post e Produtos usa o nome da aba", () => {
    const d = lerSrc("components/app/DiaryBoard.tsx");
    expect(d).toContain("será liberado pela We Tech");
    expect(d).toContain('settings?.available !== false && <button className="btn sm"');
    const p = lerSrc("components/app/ProductsBoard.tsx");
    expect(p).toContain('title="Produtos e serviços"');
    expect(p).toContain("Repor estoque");
    expect(designCss).toMatch(/\.products \.price-tag \{\s*background: none;\s*border: 0;/);
  });
});

describe("PET-139: revisão", () => {
  it("o seletor Creche/Hotel marcado tem texto legível e o carrinho fica abaixo do painel Mais", () => {
    expect(crecheCss).toMatch(/\.tq-kind button\.on \{ background: var\(--brand\); color: var\(--on-brand/);
    const bloco = designCss.slice(designCss.indexOf("PET-139: no celular e a 768 px"));
    expect(bloco).toMatch(/\.cart \{[^}]*z-index: 30;/);
    expect(bloco).not.toContain("z-index: 41");
  });
});

describe("PET-139: agenda, entrada e toque", () => {
  it("Cancelar e Faltou pedem confirmação antes de agir", () => {
    const det = lerSrc("components/app/AppointmentDetail.tsx");
    expect(det).toContain('status: "faltou"');
    expect(det).toContain('status: "cancelado"');
    expect(det).not.toContain('onClick={() => setStatus("cancelado")}');
    expect(det).not.toContain('onClick={() => setStatus("faltou")}');
    expect(det).toContain("Sim, cancelar");
    expect(det).toContain("Sim, marcar falta");
  });

  it("a gaveta de entrada responde sempre e diz o que falta junto do campo", () => {
    const hoje = lerSrc("components/creche/Hoje.tsx");
    expect(hoje).toContain("Escreva o motivo da entrada com a vacina vencida.");
    expect(hoje).toContain("Escolha o que aconteceu com a vacina vencida");
    expect(hoje).toContain("<ActionButton busy={busy} disabled={!prep} onClick={submit}>");
  });

  it("Ver todas, cores prontas e brilho têm 44 px", () => {
    expect(crecheCss).toMatch(/\.cr-more \{ min-height: 44px;/);
    expect(crecheCss).toMatch(/\.swatch \{ width: 44px; height: 44px; \}/);
    expect(crecheCss).toMatch(/input\[type="range"\][^}]*min-height: 44px/);
  });
});

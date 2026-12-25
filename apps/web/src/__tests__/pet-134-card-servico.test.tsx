import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardServico, FaixaServico, nomeAcessivel, servicoDeLinha, servicoDoAtendimento } from "@/components/CardServico";

afterEach(cleanup);

const css = (f: string) => readFileSync(join(process.cwd(), "src/styles", f), "utf8");
const token = (name: string) => css("base.css").match(new RegExp(`--${name}: (#[0-9a-f]{6});`))![1]!;
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe("PET-134 · card identificável por serviço", () => {
  it("cada serviço tem faixa com imagem e nome escrito, e o card leva o serviço nos dados", () => {
    for (const [s, nome] of [["creche", "Creche"], ["banho", "Banho"], ["hotel", "Hotel"]] as const) {
      const { container, unmount } = render(<CardServico servico={s} nome="Paçoca" situacao="chegou 9h" />);
      const card = container.querySelector(".cs")!;
      expect(card.getAttribute("data-servico")).toBe(s);
      expect(card.querySelector(".cs-faixa svg")).toBeTruthy();
      expect(card.querySelector(".cs-faixa .cs-servico")?.textContent).toBe(nome);
      unmount();
    }
  });

  it("o nome acessível diz pet, serviço e situação; clicar no card abre, e o botão principal não abre", () => {
    const abrir = vi.fn();
    const passo = vi.fn();
    render(
      <CardServico servico="banho" nome="Paçoca" situacao="banho às 14h30" onAbrir={abrir}>
        <button type="button" className="btn" onClick={passo}>
          Dar entrada
        </button>
      </CardServico>,
    );
    expect(nomeAcessivel("Paçoca", "banho", "banho às 14h30")).toBe("Paçoca, banho, banho às 14h30");
    fireEvent.click(screen.getByRole("button", { name: "Paçoca, banho, banho às 14h30" }));
    expect(abrir).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Dar entrada" }));
    expect(passo).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("estado vai no corpo, com o motivo escrito, e nunca na faixa", () => {
    const { container } = render(<CardServico servico="hotel" nome="Lola" aviso={{ texto: "Vacina vencida", tom: "erro" }} />);
    expect(container.querySelector(".cs-corpo .cs-aviso.erro")?.textContent).toContain("Vacina vencida");
    expect(container.querySelector(".cs-faixa .cs-aviso")).toBeNull();
  });

  it("outro serviço no mesmo dia é um selo com texto na cor desse serviço, no corpo; o serviço do próprio card não repete", () => {
    const { container, rerender } = render(<CardServico servico="creche" nome="Luna" nota="Banho 15h00" outro="banho" />);
    const selo = container.querySelector(".cs-corpo .cs-extra")!;
    expect(selo.getAttribute("data-servico")).toBe("banho");
    expect(selo.textContent).toBe("Banho 15h00");
    expect(container.querySelector(".cs-faixa .cs-extra")).toBeNull();
    expect(css("card-servico.css")).toMatch(/\.cs-extra::before\s*\{\s*content: "\+"/);
    rerender(<CardServico servico="banho" nome="Luna" nota="Banho 15h00" outro="banho" />);
    expect(container.querySelector(".cs-extra")).toBeNull();
  });

  it("o serviço vem da linha da API e do atendimento da agenda; van e consulta ficam de fora", () => {
    expect(servicoDeLinha("hospedagem")).toBe("hotel");
    expect(servicoDeLinha("banho")).toBe("banho");
    expect(servicoDeLinha("transporte")).toBeNull();
    // o serviço vem da API (serviceKind): o nome do atendimento não decide nada
    expect(servicoDoAtendimento({ serviceKind: "creche" })).toBe("creche");
    expect(servicoDoAtendimento({ serviceKind: "hotel" })).toBe("hotel");
    expect(servicoDoAtendimento({ serviceKind: "banho" })).toBe("banho");
    expect(servicoDoAtendimento({ serviceKind: null })).toBeNull();
    expect(servicoDoAtendimento({})).toBeNull();
    // API sem o campo (versão antiga): creche e hotel pela linha e pela vaga, banho só pelo nome
    expect(servicoDoAtendimento({ name: "Diária", serviceLine: "creche", occupiesSlot: true })).toBe("creche");
    expect(servicoDoAtendimento({ name: "Pernoite", serviceLine: "hospedagem", occupiesSlot: true })).toBe("hotel");
    expect(servicoDoAtendimento({ name: "Van", serviceLine: "transporte", occupiesSlot: true })).toBeNull();
    expect(servicoDoAtendimento({ name: "Banho e tosa", serviceLine: "creche", occupiesSlot: false })).toBe("banho");
    // com o campo presente o nome não decide: consulta pós-banho do veterinário não é banho
    expect(servicoDoAtendimento({ name: "Consulta pós-banho", serviceLine: "creche", occupiesSlot: false, serviceKind: null })).toBeNull();
  });

  it("o pedido de reserva pega o serviço pelo título", async () => {
    const { servicoDoTitulo } = await import("@/components/CardServico");
    expect(servicoDoTitulo("Hotel, 22/12 a 29/12")).toBe("hotel");
    expect(servicoDoTitulo("Creche, 22/12")).toBe("creche");
    expect(servicoDoTitulo("Banho, 22/12")).toBe("banho");
    expect(servicoDoTitulo("Transporte, 22/12")).toBeNull();
  });

  it("a gaveta usa a faixa do serviço no topo", () => {
    const { container } = render(<FaixaServico servico="hotel" />);
    expect(container.querySelector(".cs-topo[data-servico='hotel'] .cs-servico")?.textContent).toBe("Hotel");
  });

  it("lista e semana: a hora fica no fluxo, o serviço escrito e nenhuma regra antiga vence a faixa lateral", () => {
    const card = css("card-servico.css");
    expect(card).not.toMatch(/\.cs-faixa-extra\s*\{[^}]*position: absolute/);
    expect(card).not.toMatch(/\[data-tamanho="semana"\] \.cs-servico\s*\{\s*display: none/);
    expect(css("app.css")).toContain(".list-appt:not(.cs) div {");
    expect(css("app.css")).not.toMatch(/^\.list-appt div \{/m);
    // a banheira da planta não repinta o texto de dentro do card
    expect(css("planta.css")).not.toMatch(/\.planta-banheira\.cheia span/);
    expect(css("planta.css")).toMatch(/\.planta-banheira > span/);
  });

  it("na semana o nome do serviço continua escrito e a hora não cai sobre o nome", () => {
    const { container } = render(<CardServico servico="hotel" tamanho="semana" nome="Frida" situacao="Pernoite · Confirmado" faixa="8h00" />);
    expect(container.querySelector(".cs-situacao")?.textContent).toBe("Hotel · Pernoite · Confirmado");
    expect(container.querySelector(".cs-linha-nome .cs-hora")?.textContent).toBe("8h00");
    expect(container.querySelector(".cs-faixa-extra")).toBeNull();
  });

  it("as cores de serviço são tokens fixos: a marca não os troca e o texto passa de 4,5:1", () => {
    const base = css("base.css");
    const card = css("card-servico.css");
    expect(card).not.toMatch(/--(acao|destaque|brand)/);
    expect(card.match(/--barra/g)?.length).toBe(1); // a marca só entra no anel de selecionado
    expect(card).toContain("var(--svc-creche)");
    for (const s of ["creche", "banho", "hotel"]) {
      expect(base).toMatch(new RegExp(`--svc-${s}: #`));
      expect(ratio("#ffffff", token(`svc-${s}`)), `branco na faixa ${s}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token("ink"), token(`svc-${s}-soft`)), `texto no corpo ${s}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token("muted"), token(`svc-${s}-soft`)), `secundário no corpo ${s}`).toBeGreaterThanOrEqual(4.5);
    }
    // estado tem cor própria, diferente das três de serviço
    const servico = ["creche", "banho", "hotel"].map((s) => token(`svc-${s}`));
    for (const e of ["sun", "danger", "ok"]) expect(servico).not.toContain(token(e));
  });
});

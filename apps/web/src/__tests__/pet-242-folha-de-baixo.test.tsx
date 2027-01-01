import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "@/components/Modal";
import { Overlay } from "@/components/Overlay";
import { Drawer } from "@/components/creche/Drawer";

const css = (name: string) => readFileSync(join(process.cwd(), "src/styles", name), "utf8");

/** Pega o conteúdo do bloco `@media (max-width: 640px) {` que contém o seletor dado. */
function folha(file: string, seletor: string): string {
  const src = css(file);
  // corta cada bloco na chave que fecha a media query
  const blocos = src
    .split("@media (max-width: 640px) {")
    .slice(1)
    .map((resto) => {
      let fundo = 1;
      for (let i = 0; i < resto.length; i++) {
        if (resto[i] === "{") fundo++;
        else if (resto[i] === "}" && --fundo === 0) return resto.slice(0, i);
      }
      return resto;
    });
  const achou = blocos.find((b) => b.includes(seletor));
  expect(achou, `bloco de 640px com ${seletor} em ${file}`).toBeTruthy();
  return achou as string;
}

// jsdom não implementa showModal/close do <dialog>
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute("open");
};

afterEach(cleanup);

describe.each([320, 375])("folha de baixo em %i px (PET-242)", (largura) => {
  it(`Modal: cabeçalho, corpo e rodapé separados; só o corpo rola (${largura})`, () => {
    window.innerWidth = largura;
    render(
      <Modal open title="Novo" onClose={vi.fn()} footer={<button>Salvar</button>}>
        <p>conteúdo</p>
      </Modal>,
    );
    const box = document.querySelector(".modal-box")!;
    expect(box.children[0]!.tagName).toBe("HEADER");
    expect(box.children[1]!.className).toBe("modal-body");
    expect(box.children[2]!.tagName).toBe("FOOTER");
    expect(screen.getByText("Salvar")).toBeTruthy();
    const c = folha("components.css", ".modal-body");
    expect(c).toMatch(/\.modal,\s*\.modal\.wide \{[^}]*width: 100%;[^}]*border-radius: 22px 22px 0 0;/);
    expect(c).toMatch(/margin: auto 0 0;/);
    expect(c).toMatch(/\.modal-body \{[^}]*min-height: 0;/);
    expect(c).toMatch(/\.modal-box > header,\s*\.modal-box > footer \{\s*flex: none;/);
  });

  it(`Overlay: sobe de baixo, largura toda, corpo rola (${largura})`, () => {
    window.innerWidth = largura;
    render(
      <Overlay open title="Menu" onClose={vi.fn()}>
        <p>itens</p>
      </Overlay>,
    );
    const box = document.querySelector(".overlay-box")!;
    expect(box.children[0]!.tagName).toBe("HEADER");
    expect(box.children[1]!.className).toBe("overlay-body");
    const c = folha("components.css", ".overlay {");
    expect(c).toMatch(/inset: auto 0 0 0;/);
    expect(c).toMatch(/width: 100%;/);
    expect(c).toMatch(/border-radius: 22px 22px 0 0;/);
    expect(c).toMatch(/\.overlay-body \{[^}]*overflow-y: auto;/);
    expect(css("components.css")).toMatch(/\.overlay::backdrop \{\s*background: var\(--panel-scrim\);/);
  });

  it(`Drawer: sobe de baixo, largura toda, rodapé fixo (${largura})`, () => {
    window.innerWidth = largura;
    render(
      <Drawer open title="Registrar" onClose={vi.fn()} footer={<button>Confirmar</button>}>
        <p>campos</p>
      </Drawer>,
    );
    const box = document.querySelector(".cr-drawer-box")!;
    expect(box.children[0]!.tagName).toBe("HEADER");
    expect(box.children[1]!.className).toContain("cr-drawer-body");
    expect(box.children[2]!.tagName).toBe("FOOTER");
    const c = folha("creche.css", ".cr-drawer {");
    expect(c).toMatch(/\.cr-drawer \{[^}]*margin: auto 0 0;[^}]*width: 100%;[^}]*border-radius: 22px 22px 0 0;/);
    expect(c).toMatch(/grid-template-rows: auto minmax\(0, 1fr\) auto;/);
    expect(css("creche.css")).toMatch(/\.cr-drawer::backdrop \{ background: rgba\(17, 17, 17, 0\.45\); \}/);
  });
});

describe("botão principal do Overlay fica à vista (PET-242)", () => {
  it("o .flow do atendimento e as ações dos formulários ficam presos na base da folha", () => {
    const c = folha("components.css", ".overlay-body .flow");
    expect(c).toMatch(/\.overlay-body \.flow,\s*\.overlay-body \.form-actions \{[^}]*position: sticky;[^}]*bottom: 0;[^}]*background: var\(--panel-bg\);/);
    expect(c).toMatch(/\.overlay-body \.flow \.btn,\s*\.overlay-body \.form-actions \.btn \{\s*min-height: 44px;/);
  });

  it("o AppointmentDetail continua pondo os botões do fluxo dentro do Overlay", () => {
    const src = readFileSync(join(process.cwd(), "src/components/app/AppointmentDetail.tsx"), "utf8");
    expect(src).toMatch(/<Overlay[^>]*>\s*\{body\}/);
    expect(src).toContain('className="flow"');
  });
});

describe("acima de 640 px nada muda (PET-242)", () => {
  it("o Overlay e a gaveta seguem ancorados à direita fora da media query", () => {
    expect(css("components.css")).toMatch(/\.overlay \{\s*position: fixed;\s*inset: 0 0 0 auto;/);
    expect(css("creche.css")).toMatch(/\.cr-drawer \{ margin: 0 0 0 auto;/);
    expect(css("components.css")).toMatch(/\.modal \{[^}]*width: min\(560px, calc\(100% - 24px\)\);/);
  });
});

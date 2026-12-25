import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
const api = vi.hoisted(() => ({ setSize: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: api }));

import { TurmaFix } from "@/components/creche/TurmaFix";

afterEach(() => {
  cleanup();
  api.setSize.mockReset();
});

describe("PET-120 · ficha recolhida e botão legível", () => {
  it("pet com turma mostra só o nome e 'Trocar'; abrir mostra a dica sob o peso", () => {
    render(<TurmaFix petId="p8" petName="Nina" turma="pequenos" weightKg={6} currentSize={null} onChanged={() => {}} />);
    expect(screen.getByRole("group", { name: "Turma de Nina" }).textContent).toContain("Turma: Pequenos");
    expect(screen.queryByLabelText("Peso (kg)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    expect(screen.getByLabelText("Peso (kg)").getAttribute("aria-describedby")).toBe("turma-dica-p8");
    expect(screen.getByText("Com o peso, a turma é sugerida pelo porte.")).toBeTruthy();
    // Mesmo botão primário das outras telas (não o contornado), mesmo desabilitado.
    const salvar = screen.getByRole("button", { name: "Salvar turma" });
    expect(salvar.className).toContain("btn");
    expect(salvar.className).not.toContain("ghost");
  });
});

describe("PET-120 · porte escolhido à mão pode ser desfeito", () => {
  it("mostra o porte atual e 'Pelo peso e idade' envia size null para o pet voltar a seguir o peso", async () => {
    const changed = vi.fn();
    render(
      <TurmaFix startOpen petId="p7" petName="Pipoca" turma="filhotes" weightKg={25} currentSize="filhote" onChanged={changed} />,
    );
    const select = screen.getByLabelText("Escolher a turma") as HTMLSelectElement;
    expect(select.value).toBe("filhote");
    expect(screen.getByRole("option", { name: "Pelo peso e idade" })).toBeTruthy();
    // Sem mexer, nada a salvar: o botão avisa em vez de ficar mudo.
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    expect(screen.getByRole("alert").textContent).toContain("Nada mudou");
    expect(api.setSize).not.toHaveBeenCalled();
    api.setSize.mockResolvedValueOnce({ petId: "p7", turma: "grandes" });
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("p7", { size: null }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith("Pipoca ficou na turma Grandes."));
  });

  it("trocar só o peso não manda size", async () => {
    api.setSize.mockResolvedValueOnce({ petId: "p7", turma: "filhotes" });
    render(<TurmaFix startOpen petId="p7" petName="Pipoca" turma="filhotes" weightKg={5} currentSize="filhote" onChanged={() => {}} />);
    fireEvent.change(screen.getByLabelText("Peso (kg)"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("p7", { weightKg: 6 }));
  });
});

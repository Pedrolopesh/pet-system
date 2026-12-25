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

describe("PET-121 · turma do pet", () => {
  it("pet sem turma: depois de escolher o porte, a tela oferece voltar a 'Pelo peso e idade' (size null)", async () => {
    render(<TurmaFix startOpen petId="p1" petName="Rex" turma={null} weightKg={null} currentSize="medio" onChanged={() => {}} />);
    expect(screen.getByRole("option", { name: "Pelo peso e idade" })).toBeTruthy();
    api.setSize.mockResolvedValueOnce({ petId: "p1", turma: "filhotes" });
    fireEvent.change(screen.getByLabelText("Escolher a turma"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    // Há um porte à mão para desfazer: manda size null mesmo sem peso (a turma sai da idade).
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("p1", { size: null }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a opção 'Pelo peso e idade' existe também para quem nunca teve porte à mão", () => {
    render(<TurmaFix startOpen petId="p2" petName="Lola" turma={null} weightKg={null} currentSize={null} onChanged={() => {}} />);
    expect(screen.getByRole("option", { name: "Pelo peso e idade" })).toBeTruthy();
  });

  it("salvar sem peso nem turma mostra o aviso do que falta", () => {
    render(<TurmaFix startOpen petId="p3" petName="Bidu" turma={null} weightKg={null} currentSize={null} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    expect(screen.getByRole("alert").textContent).toBe("Informe o peso do pet ou escolha a turma para salvar.");
    expect(api.setSize).not.toHaveBeenCalled();
  });

  it("com o porte voltando a 'peso e idade' e um peso informado, envia size null", async () => {
    render(<TurmaFix startOpen petId="p4" petName="Zeca" turma="medios" weightKg={12} currentSize="medio" onChanged={() => {}} />);
    api.setSize.mockResolvedValueOnce({ petId: "p4", turma: "medios" });
    fireEvent.change(screen.getByLabelText("Escolher a turma"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar turma" }));
    await waitFor(() => expect(api.setSize).toHaveBeenCalledWith("p4", { size: null }));
  });
});

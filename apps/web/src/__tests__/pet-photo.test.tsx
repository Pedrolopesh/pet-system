import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPetPhoto, PetAvatar, PetPhotoButton } from "@/components/PetPhoto";

afterEach(cleanup);

describe("foto do pet (PET-35)", () => {
  it("pet sem foto mostra o ícone da espécie; com foto, a imagem do link", () => {
    const { container, rerender } = render(<PetAvatar photoUrl={null} species="gato" name="Mia" />);
    expect(container.textContent).toBe("🐱");
    expect(container.querySelector("img")).toBeNull();
    rerender(<PetAvatar photoUrl="https://r2.example/x?sig=1" species="gato" name="Mia" />);
    expect(screen.getByAltText("Foto de Mia").getAttribute("src")).toBe("https://r2.example/x?sig=1");
  });

  it("confere formato e tamanho antes de enviar", () => {
    expect(checkPetPhoto({ type: "image/jpeg", size: 5 * 1024 * 1024 })).toBeNull();
    expect(checkPetPhoto({ type: "image/webp", size: 10 })).toBeNull();
    expect(checkPetPhoto({ type: "application/pdf", size: 10 })).toMatch(/JPEG, PNG ou WebP/);
    expect(checkPetPhoto({ type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
  });

  it("botão diz Enviar ou Trocar e só envia arquivo válido", async () => {
    const onPick = vi.fn(() => Promise.resolve());
    const onError = vi.fn();
    const { rerender, container } = render(<PetPhotoButton hasPhoto={false} petName="Bidu" onPick={onPick} onError={onError} />);
    expect(screen.getByRole("button", { name: /Enviar foto/ })).toBeTruthy();
    rerender(<PetPhotoButton hasPhoto petName="Bidu" onPick={onPick} onError={onError} />);
    expect(screen.getByRole("button", { name: /Trocar foto/ })).toBeTruthy();

    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    expect(input.accept).toBe("image/jpeg,image/png,image/webp");
    fireEvent.change(input, { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
    expect(onError).toHaveBeenCalledOnce();
    expect(onPick).not.toHaveBeenCalled();

    const ok = new File(["x"], "a.jpg", { type: "image/jpeg" });
    fireEvent.change(input, { target: { files: [ok] } });
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(ok));
  });
});

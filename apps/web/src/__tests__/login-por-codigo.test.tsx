import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { start, replace, requestCode, verifyCode } = vi.hoisted(() => ({
  start: vi.fn(),
  replace: vi.fn(),
  requestCode: vi.fn(async () => ({ ok: true })),
  verifyCode: vi.fn(async () => ({ accessToken: "t" })),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace, push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: null, start, restore: vi.fn(async () => false) }),
}));
vi.mock("@/lib/api", () => ({
  authApi: { login: vi.fn(), signup: vi.fn(), demo: vi.fn(), requestCode, verifyCode },
}));

import EntrarPage from "@/app/entrar/page";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("login por código do e-mail", () => {
  it("pede o código, mostra o campo e entra com ele", async () => {
    render(<EntrarPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com código por e-mail" }));
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "dona@exemplo.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    await waitFor(() => expect(requestCode).toHaveBeenCalledWith("dona@exemplo.com"));
    const campo = await screen.findByLabelText(/Código recebido/);
    fireEvent.change(campo, { target: { value: "12a3456" } });
    expect((campo as HTMLInputElement).value).toBe("123456");
    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    await waitFor(() => expect(verifyCode).toHaveBeenCalledWith("dona@exemplo.com", "123456"));
    expect(start).toHaveBeenCalled();
  });

  it("avisa o tutor, antes e depois do envio, que o código é da equipe e onde entrar", async () => {
    render(<EntrarPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com código por e-mail" }));
    expect(screen.getByTestId("aviso-tutor").textContent).toMatch(/É tutor\?.*link que a sua creche enviou/);
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "dona@exemplo.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
    await screen.findByLabelText(/Código recebido/);
    expect(screen.getByTestId("aviso-tutor")).toBeTruthy();
  });

  it("dá para voltar para a senha", async () => {
    render(<EntrarPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Entrar com código por e-mail" }));
    fireEvent.click(screen.getByRole("button", { name: "Entrar com senha" }));
    expect(await screen.findByLabelText("Senha")).toBeTruthy();
  });
});

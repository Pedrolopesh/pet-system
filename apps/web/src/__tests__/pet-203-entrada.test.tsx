import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  login: vi.fn(),
  signup: vi.fn(),
  demo: vi.fn(async () => ({ accessToken: "t" })),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("expirou=1"),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: unknown; href: string }) => <a href={href}>{children as never}</a>,
}));
vi.mock("@/lib/api", () => ({
  authApi: { login: api.login, signup: api.signup, demo: api.demo, requestCode: vi.fn(), verifyCode: vi.fn() },
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ me: null, start: vi.fn(), restore: vi.fn().mockResolvedValue(false), logout: vi.fn(), can: () => true }),
}));
vi.mock("@/lib/loja", () => ({
  useLoja: () => ({ doCaminho: false, prefixo: "", slug: "" }),
  lojaLink: () => "/portal",
}));
vi.mock("@/components/auth/AuthShell", () => ({ useEntrada: () => ({ estado: "nenhuma" }) }));

import { ApiError } from "@/lib/http";
import { LoginForm } from "@/components/auth/LoginForm";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function irParaCriarConta() {
  fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
}

function preencherCriarConta() {
  fireEvent.change(screen.getByLabelText(/Nome da creche/), { target: { value: "Creche do Bairro" } });
  fireEvent.change(screen.getByLabelText(/Seu nome/), { target: { value: "Dona Ana" } });
  fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: "ana@exemplo.com" } });
  fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: "senha1234" } });
}

describe("PET-203: entrada com frase de exemplo e erros no topo e junto ao campo", () => {
  it("Criar conta tem só 4 campos, sem checkbox, e envia creche sem dados de exemplo", async () => {
    api.signup.mockResolvedValue({ accessToken: "t", shop: { slug: "creche-do-bairro" } });
    const { container } = render(<LoginForm />);
    irParaCriarConta();
    expect(screen.getByLabelText(/Nome da creche/)).toBeTruthy();
    expect(screen.getByLabelText(/Seu nome/)).toBeTruthy();
    expect(screen.getByLabelText(/E-mail/)).toBeTruthy();
    expect(screen.getByLabelText(/^Senha/)).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByText("O que o seu negócio faz?")).toBeNull();
    expect(screen.queryByText(/Começar com serviços/)).toBeNull();
    preencherCriarConta();
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e começar" }));
    await waitFor(() =>
      expect(api.signup).toHaveBeenCalledWith(
        expect.objectContaining({ businessTypes: ["creche", "hotel"], withSampleData: false, shopName: "Creche do Bairro" }),
      ),
    );
    expect(container.querySelectorAll("form input").length).toBe(4);
  });

  it("a frase da demonstração aparece abaixo do formulário, acima do botão, nas duas abas", () => {
    const { container } = render(<LoginForm />);
    expect(screen.getByText("Quer ver o sistema com dados de exemplo?")).toBeTruthy();
    const frase = screen.getByText("Quer ver o sistema com dados de exemplo?");
    const botao = screen.getByRole("button", { name: "Entrar na creche de demonstração" });
    expect(frase.compareDocumentPosition(botao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector(".demo-phrase")).toBeTruthy();
    irParaCriarConta();
    expect(screen.getByText("Quer ver o sistema com dados de exemplo?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entrar na creche de demonstração" })).toBeTruthy();
  });

  it("senha errada aparece no topo e só sob a senha, sem marcar o e-mail", async () => {
    api.login.mockRejectedValue(new ApiError(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos"));
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: "ana@exemplo.com" } });
    fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: "errada123" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(screen.getAllByText("E-mail ou senha incorretos.")).toHaveLength(2));
    const senha = screen.getByLabelText(/^Senha/);
    expect(senha.getAttribute("aria-invalid")).toBe("true");
    const emailCampo = document.querySelector('input[type="email"]') as HTMLInputElement;
    expect(emailCampo.getAttribute("aria-invalid")).toBeNull();
    const msg = document.getElementById(senha.getAttribute("aria-describedby") ?? "");
    expect(msg?.textContent).toContain("E-mail ou senha incorretos.");
  });

  it("campo vazio aparece no topo e junto ao campo, sem chamar a API", async () => {
    const { container } = render(<LoginForm />);
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(screen.getAllByText("Informe seu e-mail")).toHaveLength(2));
    const email = screen.getByLabelText(/E-mail/);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(api.login).not.toHaveBeenCalled();
  });

  it("senha curta da API cai junto à senha e no topo; e-mail já usado fica só no topo", async () => {
    api.signup.mockRejectedValueOnce(
      new ApiError(400, "VALIDATION_ERROR", "Dados inválidos", { issues: [{ path: "password", message: "mínimo de 8 caracteres" }] }),
    );
    render(<LoginForm />);
    irParaCriarConta();
    preencherCriarConta();
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e começar" }));
    await waitFor(() => expect(screen.getByText("A senha precisa ter pelo menos 8 caracteres")).toBeTruthy());
    expect(screen.getByLabelText(/^Senha/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("mínimo de 8 caracteres.")).toBeTruthy();

    api.signup.mockRejectedValueOnce(new ApiError(409, "EMAIL_TAKEN", "Este e-mail já tem uma conta"));
    fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: "senha1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e começar" }));
    await waitFor(() => expect(screen.getAllByText("Este e-mail já tem uma conta. Tente entrar.")).toHaveLength(1));
    expect(screen.getByLabelText(/E-mail/).getAttribute("aria-invalid")).toBeNull();
  });

  it("a mensagem de sessão expirada continua na aba Entrar", () => {
    render(<LoginForm />);
    expect(screen.getByText("Sua sessão expirou. Entre de novo.")).toBeTruthy();
  });

  it("o botão da demonstração chama a demonstração sem criar conta", async () => {
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar na creche de demonstração" }));
    await waitFor(() => expect(api.demo).toHaveBeenCalledTimes(1));
    expect(api.signup).not.toHaveBeenCalled();
  });
});

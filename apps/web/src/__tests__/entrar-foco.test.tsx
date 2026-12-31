import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const sessao = vi.hoisted(() => ({ me: null, restore: () => Promise.resolve(false), login: vi.fn(), signup: vi.fn(), demo: vi.fn(), setSession: vi.fn() }));
vi.mock("@/lib/session", () => ({ useSession: () => sessao }));
vi.mock("@/components/auth/AuthShell", () => ({ useEntrada: () => ({ estado: "padrao" }) }));
vi.mock("@/lib/loja", () => ({ useLoja: () => ({ slug: "" }), lojaLink: () => "/" }));

import { LoginForm } from "@/components/auth/LoginForm";

afterEach(cleanup);

describe("entrada: foco", () => {
  it("depois do aviso de campo vazio, digitar no e-mail não leva o foco para a senha", () => {
    const { container } = render(<LoginForm />);
    fireEvent.submit(container.querySelector("form")!);
    const email = screen.getByLabelText(/e-mail/i) as HTMLInputElement;
    expect(document.activeElement).toBe(email);
    fireEvent.change(email, { target: { value: "x" } });
    expect(document.activeElement).toBe(email);
  });
});

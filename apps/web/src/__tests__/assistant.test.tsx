import type { AssistantThread } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/http";

let history: AssistantThread = { messages: [] };
const ask = vi.fn((_body: string): Promise<AssistantThread> => Promise.resolve(history));

vi.mock("@/lib/tutor", async (orig) => {
  const real = await orig<typeof import("@/lib/tutor")>();
  return {
    ...real,
    tutorApi: {
      ...real.tutorApi,
      assistant: {
        thread: () => Promise.resolve(history),
        ask: (_slug: string, body: string) => ask(body),
      },
      support: {
        thread: () => Promise.resolve({ id: "", channel: "portal" as const, messages: [] }),
        send: vi.fn(),
      },
    },
  };
});

import { TutorAssistant } from "@/components/portal/TutorAssistant";
import { TutorAtendimento } from "@/components/portal/TutorAtendimento";

Element.prototype.scrollIntoView = function scrollIntoView(): void {};

const m = (id: string, role: "tutor" | "assistente", body: string) => ({
  id,
  role,
  body,
  createdAt: "2026-11-10T15:00:00.000Z",
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("assistente de IA no portal do tutor (PET-36)", () => {
  it("mostra o histórico e envia a pergunta", async () => {
    history = { messages: [m("1", "tutor", "quando vence a vacina?"), m("2", "assistente", "Vence em 20/12.")] };
    render(<TutorAssistant slug="ctd" />);
    expect(await screen.findByText("quando vence a vacina?")).toBeTruthy();
    expect(screen.getByText("Vence em 20/12.")).toBeTruthy();
    expect(screen.getByText(/Para agendar ou cancelar, use os botões do portal/)).toBeTruthy();

    const send = screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "  e a próxima?  " } });
    history = { messages: [...history.messages, m("3", "tutor", "e a próxima?"), m("4", "assistente", "Na sexta.")] };
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText("Na sexta.")).toBeTruthy();
    expect(ask).toHaveBeenCalledWith("e a próxima?");
    expect((box as HTMLTextAreaElement).value).toBe("");
  });

  it.each([
    ["vazio", ""],
    ["só com espaços", "   "],
  ])("com o campo %s mostra o erro e não chama a API", async (_n, value) => {
    history = { messages: [] };
    render(<TutorAssistant slug="ctd" />);
    const box = await screen.findByRole("textbox");
    const send = screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.change(box, { target: { value } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(2);
    for (const a of alerts) expect(a.textContent).toBe("Digite sua pergunta antes de enviar.");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(ask).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "oi" } });
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    expect(box.getAttribute("aria-invalid")).toBeNull();
  });

  it("só desabilita o botão enquanto o envio está em andamento", async () => {
    history = { messages: [] };
    let done: (t: AssistantThread) => void = () => {};
    ask.mockImplementationOnce(() => new Promise<AssistantThread>((r) => (done = r)));
    render(<TutorAssistant slug="ctd" />);
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "oi" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const busy = (await screen.findByRole("button", { name: "Enviando..." })) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    done(history);
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it("limita a pergunta a 1000 caracteres", async () => {
    history = { messages: [] };
    render(<TutorAssistant slug="ctd" />);
    expect((await screen.findByRole("textbox")).getAttribute("maxlength")).toBe("1000");
    expect(screen.getByText(/quando vence a vacina do seu pet/)).toBeTruthy();
  });

  it("com o provedor fora do ar mostra o aviso amigável e mantém o histórico e a pergunta", async () => {
    history = { messages: [m("1", "tutor", "oi"), m("2", "assistente", "Olá!")] };
    ask.mockRejectedValueOnce(
      new ApiError(503, "ASSISTANT_UNAVAILABLE", "Não consegui responder agora. Tente de novo em instantes."),
    );
    render(<TutorAssistant slug="ctd" />);
    const box = await screen.findByRole("textbox");
    fireEvent.change(box, { target: { value: "vence quando?" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Não consegui responder agora");
    expect(screen.getByText("Olá!")).toBeTruthy();
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe("vence quando?"));
  });

  it("no limite de perguntas mostra o motivo que a API deu", async () => {
    history = { messages: [] };
    ask.mockRejectedValueOnce(new ApiError(429, "RATE_LIMITED", "Você chegou ao limite de perguntas de hoje."));
    render(<TutorAssistant slug="ctd" />);
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "oi" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("limite de perguntas de hoje");
  });

  it("a aba de atendimento começa no assistente e troca para a creche", async () => {
    history = { messages: [], available: true };
    render(<TutorAtendimento slug="ctd" shopName="CTD" />);
    expect(await screen.findByRole("heading", { name: "Assistente virtual" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Falar com a creche" }));
    expect(await screen.findByRole("heading", { name: "Fale com a creche" })).toBeTruthy();
  });

  it("sem chave do provedor mostra direto a conversa com a creche", async () => {
    history = { messages: [], available: false };
    render(<TutorAtendimento slug="ctd" shopName="CTD" />);
    expect(await screen.findByRole("heading", { name: "Fale com a creche" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Assistente virtual" })).toBeNull();
  });
});

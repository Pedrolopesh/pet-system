import type { DiaryMedia, TranscriptionSettings } from "@petsystem/contracts";
import { checkAudioLimit, TRANSCRIPTION_NOTICE } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const setTranscription = vi.fn((_enabled: boolean) => Promise.resolve({} as TranscriptionSettings));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  diaryApi: { setTranscription: (e: boolean) => setTranscription(e) },
}));

import { AudioRecorder } from "@/components/app/AudioRecorder";
import { TranscriptionSettingsCard } from "@/components/app/TranscriptionSettingsCard";
import { MediaGrid } from "@/components/DiaryMedia";
import { ToastProvider } from "@/lib/toast";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const clip = (over: Partial<DiaryMedia> = {}): DiaryMedia => ({
  id: "a1",
  kind: "audio",
  url: "https://midia.exemplo.com/a.weba",
  contentType: "audio/webm",
  sizeBytes: 1000,
  transcript: "A Mel brincou bastante hoje.",
  transcriptState: "pronta",
  ...over,
});

const settings = (over: Partial<TranscriptionSettings> = {}): TranscriptionSettings => ({
  available: true,
  enabled: false,
  acceptedAt: null,
  acceptedBy: null,
  ...over,
});

const card = (s: TranscriptionSettings, canEdit: boolean, onSaved = vi.fn()) =>
  render(
    <ToastProvider>
      <TranscriptionSettingsCard settings={s} canEdit={canEdit} onSaved={onSaved} />
    </ToastProvider>,
  );

describe("áudio no dia do pet", () => {
  it("o tutor ouve o áudio e lê o texto, sem botão de corrigir", () => {
    const { container } = render(<MediaGrid media={[clip()]} />);
    expect(container.querySelector("audio")?.getAttribute("src")).toBe("https://midia.exemplo.com/a.weba");
    expect(screen.getByText("A Mel brincou bastante hoje.")).toBeTruthy();
    expect(screen.getByText("Transcrição automática")).toBeTruthy();
    expect(screen.queryByText("Corrigir texto")).toBeNull();
  });

  it("enquanto a transcrição não termina, tutor e equipe veem o aviso de que o texto está a caminho", () => {
    const pendente = clip({ transcript: null, transcriptState: "pendente" });
    const { container, unmount } = render(<MediaGrid media={[pendente]} />);
    expect(container.querySelector("audio")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Transcrição em andamento");
    unmount();
    render(<MediaGrid media={[pendente]} onEditTranscript={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("Transcrição em andamento");
    expect(screen.queryByText("Escrever texto")).toBeNull();
  });

  it("sem texto, só o player aparece", () => {
    const { container } = render(<MediaGrid media={[clip({ transcript: null, transcriptState: "nenhuma" })]} />);
    expect(container.querySelector("audio")).not.toBeNull();
    expect(screen.queryByText("Transcrição automática")).toBeNull();
  });

  it("a equipe corrige o texto e a tela manda o novo texto", async () => {
    const edit = vi.fn(() => Promise.resolve());
    render(<MediaGrid media={[clip()]} onEditTranscript={edit} />);
    fireEvent.click(screen.getByText("Corrigir texto"));
    fireEvent.change(screen.getByLabelText("Texto do áudio"), { target: { value: "A Mel comeu tudo." } });
    fireEvent.click(screen.getByText("Salvar texto"));
    await waitFor(() => expect(edit).toHaveBeenCalledWith("a1", "A Mel comeu tudo."));
  });

  it("texto vazio não é enviado e a mensagem diz o que fazer", () => {
    const edit = vi.fn(() => Promise.resolve());
    render(<MediaGrid media={[clip()]} onEditTranscript={edit} />);
    fireEvent.click(screen.getByText("Corrigir texto"));
    fireEvent.change(screen.getByLabelText("Texto do áudio"), { target: { value: "  " } });
    fireEvent.click(screen.getByText("Salvar texto"));
    expect(screen.getByRole("alert").textContent).toContain("Escreva o texto");
    expect(edit).not.toHaveBeenCalled();
  });

  it("transcrição que falhou deixa a equipe digitar o texto", () => {
    render(<MediaGrid media={[clip({ transcript: null, transcriptState: "falhou" })]} onEditTranscript={vi.fn()} />);
    expect(screen.getByText(/Não deu para transcrever/)).toBeTruthy();
    expect(screen.getByText("Escrever texto")).toBeTruthy();
  });
});

describe("gravar áudio ao postar", () => {
  it("aparelho sem gravação mostra o que fazer em vez de ficar mudo", async () => {
    render(<AudioRecorder audio={null} onChange={vi.fn()} transcricao />);
    fireEvent.click(screen.getByText("Gravar áudio"));
    expect((await screen.findByRole("alert")).textContent).toContain("não grava áudio");
    expect(screen.getByText(/O texto aparece depois de publicar/)).toBeTruthy();
  });

  it("gravação acima do limite da creche mostra a recusa junto do campo", () => {
    const limits = { maxPhotoBytes: 1024 * 1024, maxVideoBytes: 100 * 1024 * 1024, maxPerPost: 5 };
    const grande = new File(["x"], "gravacao.webm", { type: "audio/webm" });
    Object.defineProperty(grande, "size", { value: 3 * 1024 * 1024 });
    const problema = checkAudioLimit(grande.size, limits);
    expect(problema).toBe("Cada áudio pode ter no máximo 1 MB");
    render(<AudioRecorder audio={grande} onChange={vi.fn()} transcricao={false} problema={problema} />);
    expect(screen.getByRole("alert").textContent).toContain("Cada áudio pode ter no máximo 1 MB");
  });

  it("áudio gravado pode ser tirado", () => {
    const onChange = vi.fn();
    render(<AudioRecorder audio={new File(["x"], "gravacao.webm", { type: "audio/webm" })} onChange={onChange} transcricao={false} />);
    expect(screen.queryByText(/O texto aparece depois/)).toBeNull();
    fireEvent.click(screen.getByText("Tirar áudio"));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

describe("configuração da transcrição (tela 18)", () => {
  it("o dono só liga depois de ler o aviso e confirmar", async () => {
    const onSaved = vi.fn();
    card(settings(), true, onSaved);
    fireEvent.click(screen.getByLabelText("Transcrever sozinho"));
    expect(screen.getByText(TRANSCRIPTION_NOTICE)).toBeTruthy();
    expect(setTranscription).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Confirmar e ligar"));
    await waitFor(() => expect(setTranscription).toHaveBeenCalledWith(true));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("cancelar o aviso não liga nada", () => {
    card(settings(), true);
    fireEvent.click(screen.getByLabelText("Transcrever sozinho"));
    fireEvent.click(screen.getByText("Cancelar"));
    expect(setTranscription).not.toHaveBeenCalled();
  });

  it("desligar não pede aviso e mostra quem aceitou", async () => {
    card(settings({ enabled: true, acceptedAt: "2026-11-10T15:00:00.000Z", acceptedBy: "Dona Ana" }), true);
    expect(screen.getByText(/Aviso aceito por Dona Ana/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Transcrever sozinho"));
    await waitFor(() => expect(setTranscription).toHaveBeenCalledWith(false));
  });

  it("quem não é dono vê o interruptor travado", () => {
    card(settings(), false);
    expect((screen.getByLabelText("Transcrever sozinho") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Só o dono da creche/)).toBeTruthy();
  });

  it("sem a chave no servidor o recurso não é oferecido e o motivo aparece", () => {
    card(settings({ available: false }), true);
    expect((screen.getByLabelText("Transcrever sozinho") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Peça à We Tech para cadastrar a chave/)).toBeTruthy();
  });
});

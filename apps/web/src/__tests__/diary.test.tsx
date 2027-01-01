import type { DiaryPost, TutorDiaryPost } from "@petsystem/contracts";
import { DIARY_DEFAULT_LIMITS } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const post: DiaryPost = {
  id: "p1",
  day: "2026-11-10",
  caption: "Dia de piscina",
  createdAt: "2026-11-10T15:00:00.000Z",
  author: "Cuidadora",
  origin: "manual",
  moment: null,
  pets: [
    { id: "a", name: "Bidu" },
    { id: "b", name: "Mel" },
  ],
  media: [
    { id: "m1", kind: "foto", url: "https://midia.exemplo.com/f1.jpg", contentType: "image/jpeg", sizeBytes: 10, transcript: null, transcriptState: "nenhuma" as const },
    { id: "m2", kind: "video", url: "https://midia.exemplo.com/v1.mp4", contentType: "video/mp4", sizeBytes: 10, transcript: null, transcriptState: "nenhuma" as const },
  ],
};

const remove = vi.fn((_id: string) => Promise.resolve());
const removePet = vi.fn((_id: string, _petId: string) => Promise.resolve({ postDeleted: false }));
const list = vi.fn(() => Promise.resolve([post]));
let envioLigado = true;
const clientsList = vi.fn((): Promise<unknown[]> => Promise.resolve([]));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  diaryApi: {
    settings: () => Promise.resolve({ limits: { maxPhotoBytes: 10485760, maxVideoBytes: 104857600, maxPerPost: 5 }, available: envioLigado, transcription: { available: false, enabled: false, acceptedAt: null, acceptedBy: null } }),
    list: () => list(),
    create: vi.fn(),
    remove: (id: string) => remove(id),
    removePet: (id: string, petId: string) => removePet(id, petId),
  },
  clientsApi: { list: () => clientsList() },
}));

const tutorDiary = vi.fn((): Promise<TutorDiaryPost[]> => Promise.resolve([]));
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  tutorApi: { diary: () => tutorDiary() },
}));

import { DiaryBoard, checkFiles } from "@/components/app/DiaryBoard";
import { dayTitleDiario, horaDoPost, MediaGrid } from "@/components/DiaryMedia";
import { TutorDiary } from "@/components/portal/TutorDiary";
import { diaryApi as realDiaryApi } from "@/lib/api";
import { ToastProvider } from "@/lib/toast";

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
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

const MB = 1024 * 1024;
const file = (size: number, type = "image/jpeg") => {
  const f = new File(["x"], "a", { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};

describe("conferência no app antes de enviar", () => {
  it("foto de 11 MB e 6ª mídia são recusadas com a mensagem do limite", () => {
    expect(checkFiles([file(11 * MB)], DIARY_DEFAULT_LIMITS)).toBe("Cada foto pode ter no máximo 10 MB");
    expect(checkFiles(Array.from({ length: 6 }, () => file(1)), DIARY_DEFAULT_LIMITS)).toBe("Cada post pode ter no máximo 5 mídias");
  });
  it("10 MB e 5 mídias passam, com vídeo junto", () => {
    expect(checkFiles([file(10 * MB), file(1), file(1), file(1), file(30 * MB, "video/mp4")], DIARY_DEFAULT_LIMITS)).toBeNull();
  });
  it("vídeo de 101 MB passa só com o limite de 150 MB", () => {
    const video = file(101 * MB, "video/mp4");
    expect(checkFiles([video], DIARY_DEFAULT_LIMITS)).toBe("Cada vídeo pode ter no máximo 100 MB");
    expect(checkFiles([video], { ...DIARY_DEFAULT_LIMITS, maxVideoBytes: 150 * MB })).toBeNull();
  });
});

describe("diário da creche", () => {
  it("lista o post com a data, os pets e quem subiu", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    expect(await screen.findByText("Dia de piscina")).toBeTruthy();
    expect(screen.getByText(/terça-feira, 10 de novembro/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Diário" })).toBeTruthy();
    expect(screen.getByText("Os tutores veem os posts dos pets deles.")).toBeTruthy();
    expect(screen.getByText("Bidu")).toBeTruthy();
    expect(screen.getByText(/Cuidadora, às \d{2}h\d{2}/)).toBeTruthy();
  });

  it("pets em etiqueta com o rosto, sem botões soltos no cartão", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    await screen.findByText("Dia de piscina");
    const etiquetas = document.querySelectorAll(".diary-pets .diary-pet");
    expect(etiquetas).toHaveLength(2);
    expect(etiquetas[0]!.querySelector("svg.pet-portrait")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tirar Bidu do post" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Apagar post" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mais ações do post" })).toBeTruthy();
  });

  it("os três pontos trazem tirar pet e apagar, e fecham com Esc", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações do post" }));
    expect(screen.getByRole("menuitem", { name: /Tirar Bidu do post/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Tirar Mel do post/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Apagar post/ })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("apagar mostra a prévia das mídias e só apaga depois da confirmação", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações do post" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Apagar post/ }));
    expect(await screen.findByText(/As 2 mídias saem do diário de Bidu, Mel/)).toBeTruthy();
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Apagar post" }).at(-1)!);
    await waitFor(() => expect(remove).toHaveBeenCalledWith("p1"));
  });

  it("tirar um pet pede confirmação e avisa quando é o último", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Mais ações do post" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Tirar Bidu do post/ }));
    expect(await screen.findByText(/O post continua no diário dos outros pets/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tirar do post" }));
    await waitFor(() => expect(removePet).toHaveBeenCalledWith("p1", "a"));
  });
});

const fotos = (n: number): DiaryPost["media"] =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i}`, kind: "foto" as const, url: `https://midia.exemplo.com/${i}.jpg`, contentType: "image/jpeg", sizeBytes: 1, transcript: null, transcriptState: "nenhuma" as const }));

describe("mídia do post (desenho 05, seção 7)", () => {
  const layout = (n: number) => render(<MediaGrid media={fotos(n)} />).container.querySelector(".media-grid")!.getAttribute("data-layout");
  it("uma foto usa a largura toda, duas ficam lado a lado, três ou mais formam uma grande e duas pequenas", () => {
    expect(layout(1)).toBe("1");
    cleanup();
    expect(layout(2)).toBe("2");
    cleanup();
    expect(layout(3)).toBe("tres");
    cleanup();
    expect(layout(3)).toBe("tres");
    expect(screen.queryByRole("button", { name: /Ver mais/ })).toBeNull();
  });
  it("com mais de três, a última mostra +N e tocar nela abre todas", () => {
    render(<MediaGrid media={fotos(5)} />);
    expect(screen.getAllByRole("img")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Ver mais 2 mídias" }));
    expect(screen.getAllByRole("img")).toHaveLength(5);
  });
  it("a área tem 180 px de altura e as fotos cobrem o espaço; a grade pequena do apagar não muda", () => {
    const css = readFileSync(resolve(__dirname, "../styles/app.css"), "utf8");
    expect(css).toMatch(/\.media-grid \{[^}]*height: 180px/);
    expect(css).toMatch(/\.media-grid img,\s*\.media-grid video \{[^}]*object-fit: cover/);
    expect(css).toMatch(/\.diary-pet \{[^}]*min-height: 36px/);
    expect(css).toMatch(/\.diary-mais \{[^}]*height: 44px/);
    expect(css).toMatch(/\.diary-pick label \{[^}]*min-height: 58px/);
    expect(css).toMatch(/\.diary-thumb-x \{[^}]*width: 40px/);
  });
  it("datas e horas como no desenho", () => {
    expect(dayTitleDiario("2026-12-26", "2026-12-26")).toBe("Hoje, 26 de dezembro");
    expect(dayTitleDiario("2026-12-25", "2026-12-26")).toMatch(/^sexta-feira, 25 de dezembro$/);
    expect(horaDoPost("2026-12-26T13:15:00")).toBe("13h15");
  });
});

describe("novo post em folha", () => {
  const cliente = (id: string, nome: string, pets: [string, string][]) => ({
    id,
    name: nome,
    pets: pets.map(([pid, pnome]) => ({ id: pid, name: pnome, species: "cao", breed: "" })),
  });
  const abrir = async () => {
    clientsList.mockResolvedValue([cliente("c1", "Ana Beatriz", [["p1", "Maria Antonieta"], ["p2", "Kiko"]]), cliente("c2", "Lígia Moura", [["p3", "Bidu"]])]);
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    await screen.findByText("Dia de piscina");
    fireEvent.click(screen.getByRole("button", { name: /Novo post/ }));
    await screen.findByText("Quem aparece");
  };
  it("abre em folha com as seções do desenho e Publicar ativo mesmo sem nada", async () => {
    await abrir();
    expect(document.querySelector("dialog.folha[open]")).toBeTruthy();
    for (const t of ["Fotos e vídeos", "Quem aparece", "Legenda"]) expect(screen.getByRole("heading", { name: t })).toBeTruthy();
    expect(screen.getByText("0 de 5")).toBeTruthy();
    expect(screen.getByText("0 marcados")).toBeTruthy();
    expect(screen.getByText("0 de 300")).toBeTruthy();
    const publicar = screen.getByRole("button", { name: "Publicar" }) as HTMLButtonElement;
    expect(publicar.disabled).toBe(false);
    fireEvent.click(publicar);
    // A mensagem aparece junto do campo que falta, em cada seção.
    expect(screen.getByText("Escolha pelo menos uma foto ou vídeo para publicar.")).toBeTruthy();
    expect(screen.getByText("Marque pelo menos um pet.")).toBeTruthy();
    expect(vi.mocked(realDiaryApi.create)).not.toHaveBeenCalled();
  });
  it("a linha inteira do pet marca e o botão conta os tutores", async () => {
    await abrir();
    expect(document.querySelectorAll(".diary-pick li svg.pet-portrait").length).toBe(3);
    fireEvent.click(screen.getByLabelText("Maria Antonieta, de Ana Beatriz"));
    fireEvent.click(screen.getByLabelText("Kiko, de Ana Beatriz"));
    expect(screen.getByRole("button", { name: "Publicar para 1 tutor" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Bidu, de Lígia Moura"));
    expect(screen.getByText("3 marcados")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Publicar para 2 tutores" })).toBeTruthy();
  });
  it("PET-233: câmera e galeria, pets marcados em chips e momento vão no envio", async () => {
    await abrir();
    expect(screen.getByRole("heading", { name: "Momento" })).toBeTruthy();
    const camera = screen.getByLabelText("Tirar foto ou gravar vídeo") as HTMLInputElement;
    expect(camera.getAttribute("capture")).toBe("environment");
    expect(screen.getByText("Câmera")).toBeTruthy();
    expect(screen.getByText("Galeria")).toBeTruthy();
    fireEvent.change(camera, { target: { files: [new File(["a"], "cam.jpg", { type: "image/jpeg" })] } });
    expect(screen.getByText("1 de 5")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Kiko, de Ana Beatriz"));
    fireEvent.click(screen.getByLabelText("Bidu, de Lígia Moura"));
    const chips = document.querySelectorAll('ul[aria-label="Pets marcados"] .diary-chip');
    expect(Array.from(chips).map((c) => c.textContent)).toEqual(["Kiko", "Bidu"]);
    fireEvent.click(screen.getByRole("button", { name: "Tirar Bidu da marcação" }));
    expect(screen.getByText("1 marcado")).toBeTruthy();
    const passeio = screen.getByRole("button", { name: "Passeio" });
    fireEvent.click(passeio);
    expect(passeio.getAttribute("aria-pressed")).toBe("true");
    vi.mocked(realDiaryApi.create).mockResolvedValueOnce(undefined as never);
    fireEvent.click(screen.getByRole("button", { name: "Publicar para 1 tutor" }));
    await waitFor(() => expect(realDiaryApi.create).toHaveBeenCalled());
    const [arquivos, pets, , momento] = vi.mocked(realDiaryApi.create).mock.calls[0]!;
    expect(arquivos).toHaveLength(1);
    expect(pets).toEqual(["p2"]);
    expect(momento).toBe("passeio");
  });
  it("PET-233: tocar de novo no momento tira a escolha (vira relato do dia)", async () => {
    await abrir();
    const esteira = screen.getByRole("button", { name: "Esteira" });
    fireEvent.click(esteira);
    fireEvent.click(esteira);
    expect(esteira.getAttribute("aria-pressed")).toBe("false");
  });
  it("PET-233: o cartão do post mostra o momento", async () => {
    list.mockResolvedValueOnce([{ ...post, moment: "almoco" }]);
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    expect(await screen.findByText("Almoço")).toBeTruthy();
  });
  it("envia as fotos escolhidas, tira miniatura pelo X e conta a legenda", async () => {
    await abrir();
    const input = screen.getByLabelText("Fotos e vídeos", { selector: "input" }) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" }), new File(["b"], "b.jpg", { type: "image/jpeg" })] } });
    expect(screen.getByText("2 de 5")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tirar b.jpg" }));
    expect(screen.getByText("1 de 5")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Legenda"), { target: { value: "Manhã no pátio" } });
    expect(screen.getByText("14 de 300")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Bidu, de Lígia Moura"));
    vi.mocked(realDiaryApi.create).mockResolvedValueOnce(undefined as never);
    fireEvent.click(screen.getByRole("button", { name: "Publicar para 1 tutor" }));
    await waitFor(() => expect(realDiaryApi.create).toHaveBeenCalled());
    const [arquivos, pets, legenda] = vi.mocked(realDiaryApi.create).mock.calls[0]!;
    expect(arquivos).toHaveLength(1);
    expect(pets).toEqual(["p3"]);
    expect(legenda).toBe("Manhã no pátio");
  });
});

describe("revisão do PET-148", () => {
  it("depois de publicar, a folha devolve o estado do Voltar ao histórico", async () => {
    clientsList.mockResolvedValue([{ id: "c1", name: "Ana", pets: [{ id: "p1", name: "Bidu", species: "cao", breed: "" }] }]);
    vi.mocked(realDiaryApi.create).mockResolvedValueOnce(undefined as never);
    const voltar = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    await screen.findByText("Dia de piscina");
    fireEvent.click(screen.getByRole("button", { name: /Novo post/ }));
    await screen.findByText("Quem aparece");
    fireEvent.change(screen.getByLabelText("Fotos e vídeos", { selector: "input" }), { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] } });
    fireEvent.click(screen.getByLabelText("Bidu, de Ana"));
    fireEvent.click(screen.getByRole("button", { name: "Publicar para 1 tutor" }));
    await waitFor(() => expect(voltar).toHaveBeenCalledTimes(1));
    expect(document.querySelector("dialog.folha[open]")).toBeNull();
    voltar.mockRestore();
  });

  it("o formulário volta limpo na próxima abertura", async () => {
    clientsList.mockResolvedValue([]);
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    await screen.findByText("Dia de piscina");
    fireEvent.click(screen.getByRole("button", { name: /Novo post/ }));
    fireEvent.change(await screen.findByLabelText("Legenda"), { target: { value: "oi" } });
    window.confirm = () => true;
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(document.querySelector("dialog.folha[open]")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Novo post/ }));
    expect((await screen.findByLabelText("Legenda") as HTMLTextAreaElement).value).toBe("");
  });

  it("envio desligado: um aviso só, sem botão Novo post e com estado vazio curto", async () => {
    envioLigado = false;
    list.mockResolvedValueOnce([]);
    try {
      render(<ToastProvider><DiaryBoard /></ToastProvider>);
      expect(await screen.findByText("Os posts dos pets aparecem aqui.")).toBeTruthy();
      expect(screen.getAllByText(/Envio de fotos desligado/)).toHaveLength(1);
      expect(document.querySelector(".diary-aviso svg")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Novo post/ })).toBeNull();
    } finally {
      envioLigado = true;
    }
  });

  it("test-results do Playwright fica fora do git", () => {
    const ignore = readFileSync(resolve(__dirname, "../../../../.gitignore"), "utf8");
    expect(ignore).toMatch(/^test-results\/$/m);
    expect(ignore).toMatch(/^playwright-report\/$/m);
  });
});

describe("portal do tutor", () => {
  it("mostra só leitura: mídias e data, sem botão de apagar nem de comentar", async () => {
    tutorDiary.mockResolvedValueOnce([
      { id: "p1", day: "2026-11-10", caption: "", createdAt: post.createdAt, origin: "manual", pets: [{ id: "a", name: "Bidu" }], media: post.media },
    ]);
    render(<TutorDiary slug="creche" />);
    expect(await screen.findByText(/10 de novembro de 2026/)).toBeTruthy();
    expect(screen.getByAltText("Foto 1")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("sem posts, explica quando as fotos aparecem", async () => {
    render(<TutorDiary slug="creche" />);
    expect(await screen.findByText("Ainda não tem fotos")).toBeTruthy();
  });
});

describe("diaryApi", () => {
  it("o envio é multipart com files, petIds em JSON e legenda, sem forçar JSON", async () => {
    vi.doUnmock("@/lib/api");
    const real = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response("{}", { status: 201 })));
    vi.stubGlobal("fetch", fetch);
    await real.diaryApi.create([new File(["x"], "a.jpg", { type: "image/jpeg" })], ["a", "b"], "oi");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toMatch(/\/v1\/diary$/);
    const body = init.body as FormData;
    expect(body.getAll("files")).toHaveLength(1);
    expect(JSON.parse(String(body.get("petIds")))).toEqual(["a", "b"]);
    expect(body.get("caption")).toBe("oi");
    expect(new Headers(init.headers).get("Content-Type")).toBeNull();
    vi.unstubAllGlobals();
    expect(realDiaryApi).toBeDefined();
  });
});

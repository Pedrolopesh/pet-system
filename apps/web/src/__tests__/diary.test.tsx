import type { DiaryPost, TutorDiaryPost } from "@petsystem/contracts";
import { DIARY_DEFAULT_LIMITS } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const post: DiaryPost = {
  id: "p1",
  day: "2026-11-10",
  caption: "Dia de piscina",
  createdAt: "2026-11-10T15:00:00.000Z",
  author: "Cuidadora",
  origin: "manual",
  pets: [
    { id: "a", name: "Bidu" },
    { id: "b", name: "Mel" },
  ],
  media: [
    { id: "m1", kind: "foto", url: "https://midia.exemplo.com/f1.jpg", contentType: "image/jpeg", sizeBytes: 10 },
    { id: "m2", kind: "video", url: "https://midia.exemplo.com/v1.mp4", contentType: "video/mp4", sizeBytes: 10 },
  ],
};

const remove = vi.fn((_id: string) => Promise.resolve());
const removePet = vi.fn((_id: string, _petId: string) => Promise.resolve({ postDeleted: false }));
const list = vi.fn(() => Promise.resolve([post]));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  diaryApi: {
    settings: () => Promise.resolve({ limits: { maxPhotoBytes: 10485760, maxVideoBytes: 104857600, maxPerPost: 5 }, available: true }),
    list: () => list(),
    create: vi.fn(),
    remove: (id: string) => remove(id),
    removePet: (id: string, petId: string) => removePet(id, petId),
  },
  clientsApi: { list: () => Promise.resolve([]) },
}));

const tutorDiary = vi.fn((): Promise<TutorDiaryPost[]> => Promise.resolve([]));
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  tutorApi: { diary: () => tutorDiary() },
}));

import { DiaryBoard, checkFiles } from "@/components/app/DiaryBoard";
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
    expect(screen.getByText(/terça-feira, 10 de novembro de 2026/i)).toBeTruthy();
    expect(screen.getByText("Bidu")).toBeTruthy();
    expect(screen.getByText(/Subiu Cuidadora/)).toBeTruthy();
  });

  it("apagar mostra a prévia das mídias e só apaga depois da confirmação", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    fireEvent.click(await screen.findByRole("button", { name: /Apagar post/ }));
    expect(await screen.findByText(/As 2 mídias saem do diário de Bidu, Mel/)).toBeTruthy();
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Apagar post" }).at(-1)!);
    await waitFor(() => expect(remove).toHaveBeenCalledWith("p1"));
  });

  it("tirar um pet pede confirmação e avisa quando é o último", async () => {
    render(<ToastProvider><DiaryBoard /></ToastProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Tirar Bidu do post" }));
    expect(await screen.findByText(/O post continua no diário dos outros pets/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tirar do post" }));
    await waitFor(() => expect(removePet).toHaveBeenCalledWith("p1", "a"));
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

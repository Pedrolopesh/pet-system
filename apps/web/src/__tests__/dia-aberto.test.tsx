import type { TutorMe, TutorPetDay } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const diaryDay = vi.fn((_slug: string, _petId: string): Promise<TutorPetDay> => Promise.reject(new Error("sem mock")));
vi.mock("@/lib/tutor", async (orig) => ({
  ...(await orig<typeof import("@/lib/tutor")>()),
  tutorApi: { diaryDay: (s: string, p: string) => diaryDay(s, p) },
}));

import { TutorDiaAberto } from "@/components/portal/TutorDiaAberto";

const pet = (id: string, name: string): TutorMe["pets"][number] => ({
  id,
  name,
  species: "cao",
  breed: "",
  pickupAddress: null,
  photoUrl: null,
  vaccines: [],
});
const mel = pet("mel", "Mel");
const rex = pet("rex", "Rex");

const media = (id: string, kind: "foto" | "video") => ({
  id,
  kind,
  url: `https://m.test/${id}`,
  contentType: kind === "foto" ? "image/jpeg" : "video/mp4",
  sizeBytes: 1,
  transcript: null,
  transcriptState: "nenhuma" as const,
});
const post = (id: string, moment: TutorPetDay["posts"][number]["moment"], caption: string, m: ReturnType<typeof media>[]) => ({
  id,
  day: "2026-11-10",
  caption,
  createdAt: "2026-11-10T15:00:00.000Z",
  origin: "manual" as const,
  pets: [{ id: "mel", name: "Mel" }],
  media: m,
  moment,
});
const vazio = { arrivedAt: null, readyAt: null, departedAt: null };

afterEach(() => {
  cleanup();
  diaryDay.mockReset();
});

describe("Dia aberto do pet", () => {
  it("mostra os grupos Almoço e Passeio, o Relato do dia e as 3 mídias", async () => {
    diaryDay.mockResolvedValue({
      petId: "mel",
      day: "2026-11-10",
      status: vazio,
      posts: [
        post("a", "almoco", "Comeu tudo", [media("f1", "foto"), media("f2", "foto")]),
        post("b", "passeio", "", [media("v1", "video")]),
        post("c", null, "Dia tranquilo", []),
      ],
    });
    const { container } = render(<TutorDiaAberto slug="c" pets={[mel]} />);
    expect(await screen.findByRole("region", { name: "Almoço" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Passeio" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Relato do dia" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Esteira" })).toBeNull();
    expect(container.querySelectorAll("img, video")).toHaveLength(3);
    expect(screen.getByText("Dia tranquilo")).toBeTruthy();
  });

  it("mídia que não carrega vira espaço reservado com a mensagem e o resto do dia continua na tela", async () => {
    diaryDay.mockResolvedValue({
      petId: "mel",
      day: "2026-11-10",
      status: vazio,
      posts: [
        post("a", "almoco", "Comeu tudo", [{ ...media("f1", "foto"), url: "https://media.test/expirada.jpg" }]),
        post("b", "passeio", "Passeio no pátio", [media("v1", "video")]),
        post("c", null, "Dia tranquilo", []),
      ],
    });
    const { container } = render(<TutorDiaAberto slug="c" pets={[mel]} />);
    const foto = await screen.findByAltText("Foto 1");
    fireEvent.error(foto);
    expect(await screen.findByText("Não foi possível carregar")).toBeTruthy();
    expect(screen.queryByAltText("Foto 1")).toBeNull();
    // Os outros posts, a faixa e a outra mídia seguem na tela.
    expect(screen.getByText("Comeu tudo")).toBeTruthy();
    expect(screen.getByText("Passeio no pátio")).toBeTruthy();
    expect(screen.getByText("Dia tranquilo")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Estado do dia" })).toBeTruthy();
    expect(container.querySelectorAll("video")).toHaveLength(1);
    // Vídeo com erro também vira espaço reservado.
    fireEvent.error(container.querySelector("video")!);
    expect(screen.getAllByText("Não foi possível carregar")).toHaveLength(2);
  });

  it("só com a entrada, pronto e saída aparecem como pendentes", async () => {
    diaryDay.mockResolvedValue({ petId: "mel", day: "2026-11-10", status: { ...vazio, arrivedAt: "2026-11-10T11:30:00.000Z" }, posts: [] });
    render(<TutorDiaAberto slug="c" pets={[mel]} />);
    const faixa = await screen.findByRole("list", { name: "Estado do dia" });
    const itens = Array.from(faixa.querySelectorAll("li")).map((li) => li.textContent);
    expect(itens[0]).toMatch(/Entrada\s*\d{2}h\d{2}/);
    expect(itens[1]).toContain("Pronto");
    expect(itens[1]).toContain("Pendente");
    expect(itens[2]).toContain("Saída");
    expect(itens[2]).toContain("Pendente");
  });

  it("com os três horários, as três etapas aparecem com hora", async () => {
    diaryDay.mockResolvedValue({
      petId: "mel",
      day: "2026-11-10",
      status: { arrivedAt: "2026-11-10T11:30:00.000Z", readyAt: "2026-11-10T20:00:00.000Z", departedAt: "2026-11-10T20:30:00.000Z" },
      posts: [],
    });
    render(<TutorDiaAberto slug="c" pets={[mel]} />);
    const faixa = await screen.findByRole("list", { name: "Estado do dia" });
    expect(faixa.textContent).not.toContain("Pendente");
    expect(faixa.querySelectorAll("li.feito")).toHaveLength(3);
  });

  it("dia sem post mostra a faixa e o estado vazio, sem erro", async () => {
    diaryDay.mockResolvedValue({ petId: "mel", day: "2026-11-10", status: vazio, posts: [] });
    render(<TutorDiaAberto slug="c" pets={[mel]} />);
    expect(await screen.findByText("Ainda não tem fotos hoje")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Estado do dia" })).toBeTruthy();
    expect(screen.queryByText("Não deu para abrir o dia")).toBeNull();
  });

  it("falha de rede mostra mensagem amigável e deixa tentar de novo", async () => {
    diaryDay.mockRejectedValueOnce(new Error("Failed to fetch"));
    diaryDay.mockResolvedValue({ petId: "mel", day: "2026-11-10", status: vazio, posts: [] });
    render(<TutorDiaAberto slug="c" pets={[mel]} />);
    expect(await screen.findByText("Não deu para abrir o dia")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Ainda não tem fotos hoje")).toBeTruthy();
  });

  it("com 2 pets, trocar no seletor pede o dia do outro pet", async () => {
    diaryDay.mockImplementation((_s, petId) =>
      Promise.resolve({
        petId,
        day: "2026-11-10",
        status: vazio,
        posts: petId === "mel" ? [post("a", "almoco", "Almoço da Mel", [])] : [post("r", "passeio", "Passeio do Rex", [])],
      }),
    );
    render(<TutorDiaAberto slug="c" pets={[mel, rex]} />);
    expect(await screen.findByText("Almoço da Mel")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Rex/ }));
    await waitFor(() => expect(screen.getByText("Passeio do Rex")).toBeTruthy());
    expect(screen.queryByText("Almoço da Mel")).toBeNull();
    expect(diaryDay).toHaveBeenLastCalledWith("c", "rex");
  });
});

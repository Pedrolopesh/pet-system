import type { DiaryConfig, DiaryConfigState, DiarySummary } from "@petsystem/contracts";
import { DIARY_CONFIG_DEFAULT, diaryConfigChanges } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let role: "dono" | "atendente" = "dono";
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { role }, shop: { isDemo: false, businessTypes: ["creche"] } },
    can: (a: string) => (a === "manageDiaryConfig" ? role === "dono" : false),
  }),
}));
const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));

const stateOf = (config: DiaryConfig, extra: Partial<DiaryConfigState> = {}): DiaryConfigState => ({
  config,
  defaults: { ...DIARY_CONFIG_DEFAULT },
  offSince: {},
  transcriptionReady: true,
  ...extra,
});
let saved: DiaryConfigState = stateOf({ ...DIARY_CONFIG_DEFAULT });
const configApi = vi.fn(() => Promise.resolve(saved));
const reviewApi = vi.fn((c: DiaryConfig) => Promise.resolve({ changes: diaryConfigChanges(saved.config, c) }));
const saveApi = vi.fn((c: DiaryConfig, _keys: string[]) => Promise.resolve(stateOf(c)));
const summaryApi = vi.fn();
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  diaryApi: {
    config: () => configApi(),
    reviewConfig: (c: DiaryConfig) => reviewApi(c),
    saveConfig: (c: DiaryConfig, k: string[]) => saveApi(c, k),
    summary: () => summaryApi(),
  },
}));

import { DaySummary, filterSummary } from "@/components/app/DaySummary";
import { DiaryConfigScreen } from "@/components/app/DiaryConfigScreen";

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

beforeEach(() => {
  role = "dono";
  saved = stateOf({ ...DIARY_CONFIG_DEFAULT });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("configuração de momentos e áudio (tela 18)", () => {
  it("abre com o padrão ligado, os blocos e os textos do desenho, sem salvar nada antes", async () => {
    render(<DiaryConfigScreen />);
    expect(await screen.findByRole("heading", { name: "Configuração de momentos e áudio" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Momentos do dia" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Áudio e transcrição" })).toBeTruthy();
    for (const nome of ["Passeio", "Esteira e adestramento", "Almoço", "Descanso", "Banho", "Gravar áudio na postagem", "Transcrever sozinho", "Tutor ouve o áudio"]) {
      expect(screen.getByRole("switch", { name: nome }).getAttribute("aria-checked")).toBe("true");
    }
    expect(screen.getAllByText("Padrão: ligado")).toHaveLength(8);
    expect(screen.getByText("Tudo no padrão.")).toBeTruthy();
    expect(screen.getByText("A transcrição usa o serviço configurado pela We Tech.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(saveApi).not.toHaveBeenCalled();
  });

  it("mostra desde quando um momento está desligado e quantas opções diferem do padrão", async () => {
    saved = stateOf({ ...DIARY_CONFIG_DEFAULT, momentEsteira: false }, { offSince: { momentEsteira: "2026-12-28T15:00:00.000Z" } });
    render(<DiaryConfigScreen />);
    expect(await screen.findByText(/Desligado pela creche em 28 de dezembro/)).toBeTruthy();
    expect(screen.getByText("1 opção diferente do padrão: Esteira e adestramento")).toBeTruthy();
  });

  it("Salvar abre o passo de conferir e só grava depois de confirmar", async () => {
    render(<DiaryConfigScreen />);
    fireEvent.click(await screen.findByRole("switch", { name: "Almoço" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    await waitFor(() => expect(within(dialog).getByText(/Almoço/)).toBeTruthy());
    expect(within(dialog).getByText(/ligado → desligado/)).toBeTruthy();
    expect(within(dialog).getByText(/Vale só para os registros novos/)).toBeTruthy();
    expect(saveApi).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar e salvar" }));
    await waitFor(() => expect(saveApi).toHaveBeenCalledTimes(1));
    expect(saveApi.mock.calls[0]![1]).toEqual(["momentAlmoco"]);
    expect(reviewApi).toHaveBeenCalledTimes(1);
  });

  it("voltar ao padrão refaz o rascunho e o aviso de falha mantém a configuração anterior", async () => {
    saved = stateOf({ ...DIARY_CONFIG_DEFAULT, audioRecord: false });
    render(<DiaryConfigScreen />);
    const audio = await screen.findByRole("switch", { name: "Gravar áudio na postagem" });
    expect(audio.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao padrão" }));
    expect(screen.getByRole("switch", { name: "Gravar áudio na postagem" }).getAttribute("aria-checked")).toBe("true");

    saveApi.mockRejectedValueOnce(new Error("falhou"));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Confirmar e salvar" }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toContain("A configuração anterior continua valendo"));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("configuração anterior continua valendo"), "error");
  });

  it("quem não pode configurar vê os valores, mas não mexe", async () => {
    role = "atendente";
    render(<DiaryConfigScreen />);
    const chave = await screen.findByRole("switch", { name: "Passeio" });
    expect((chave as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Só o dono e o gerente/)).toBeTruthy();
  });

  it("avisa quando a transcrição ainda não roda neste servidor", async () => {
    saved = stateOf({ ...DIARY_CONFIG_DEFAULT }, { transcriptionReady: false });
    render(<DiaryConfigScreen />);
    expect(await screen.findByText(/A transcrição só roda depois que o dono liga e aceita o aviso/)).toBeTruthy();
  });
});

const pet = (over: Partial<DiarySummary["pets"][number]>): DiarySummary["pets"][number] => ({
  petId: "p1",
  name: "Mel",
  breed: "Golden Retriever",
  species: "cao",
  size: "grande",
  records: 4,
  breakdown: { arrival: 1, posts: 3, bath: 0 },
  momentsDone: 3,
  momentsTotal: 5,
  lastMoment: "passeio",
  lastRecordAt: "2026-12-29T13:15:00.000Z",
  lastRecordKind: "foto",
  hasReport: true,
  hasAudio: false,
  hasBath: false,
  ...over,
});
const summary: DiarySummary = {
  day: "2026-12-29",
  totals: { pets: 3, withReport: 2, withoutReport: 1, audiosTranscribed: 1 },
  pets: [
    pet({}),
    pet({ petId: "p2", name: "Thor", breed: "Labrador", hasBath: true, lastMoment: "banho", lastRecordKind: "banho", records: 2, momentsDone: 1 }),
    pet({ petId: "p3", name: "Bento", breed: "Beagle", size: "medio", hasReport: false, hasAudio: true, records: 1, breakdown: { arrival: 1, posts: 0, bath: 0 }, momentsDone: 0, lastMoment: "entrada", lastRecordKind: "chegada" }),
  ],
};

describe("resumo do dia por pet (tela 04)", () => {
  it("mostra os quatro totais, os filtros com contagem e a lista com o que foi gravado", async () => {
    summaryApi.mockResolvedValue(summary);
    const abrir = vi.fn();
    render(<DaySummary onOpenMural={abrir} />);
    expect(await screen.findByRole("heading", { name: "Resumo do dia por pet" })).toBeTruthy();
    for (const rotulo of ["Pets no dia", "Com relato", "Sem relato", "Áudios com transcrição"]) expect(screen.getByText(rotulo)).toBeTruthy();
    expect(screen.getByText("creche e hotel")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Todos · 3" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sem relato · 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Com áudio · 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Banho · 1" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Pets de hoje" })).toBeTruthy();
    expect(screen.getByText("Mel · Golden Retriever")).toBeTruthy();
    expect(screen.getByText("3 de 5")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Abrir dia" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));
    expect(abrir).toHaveBeenCalledWith(true);
  });

  it("os filtros recortam a lista e dia sem pets mostra o estado vazio", async () => {
    summaryApi.mockResolvedValue(summary);
    render(<DaySummary onOpenMural={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Sem relato · 1" }));
    expect(screen.getByText("Bento · Beagle")).toBeTruthy();
    expect(screen.queryByText("Mel · Golden Retriever")).toBeNull();
    expect(filterSummary(summary.pets, "banho").map((p) => p.name)).toEqual(["Thor"]);
    expect(filterSummary(summary.pets, "com_audio").map((p) => p.name)).toEqual(["Bento"]);
    cleanup();
    summaryApi.mockResolvedValue({ day: "2026-12-29", totals: { pets: 0, withReport: 0, withoutReport: 0, audiosTranscribed: 0 }, pets: [] });
    render(<DaySummary onOpenMural={vi.fn()} />);
    expect(await screen.findByText("Nenhum pet no dia")).toBeTruthy();
  });

  it("erro ao carregar diz o que houve e deixa tentar de novo", async () => {
    summaryApi.mockRejectedValueOnce(new Error("sem rede")).mockResolvedValueOnce(summary);
    render(<DaySummary onOpenMural={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Pets de hoje")).toBeTruthy();
  });
});

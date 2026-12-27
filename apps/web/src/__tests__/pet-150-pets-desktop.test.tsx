import type { PetList } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Diego", role: "dono" }, shop: { name: "Patas", isDemo: false, businessTypes: ["creche"] } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(""), useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));
const api = vi.hoisted(() => ({ pets: vi.fn(), ficha: vi.fn() }));
vi.mock("@/lib/api", () => ({ crecheApi: api, clientsApi: { create: vi.fn() }, clinicApi: { updateHealth: vi.fn() } }));
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};

import { PetsTutores } from "@/components/creche/PetsTutores";

const vac = (state: "em_dia" | "vencida", label: string) => ({ state, label, vaccine: null, dueDay: null, days: null });
const item = (petId: string, name: string, tutor: string, state: "em_dia" | "vencida", label: string) => ({
  petId,
  name,
  breed: "Spitz",
  species: "cao" as const,
  ageText: "8 kg",
  tutorName: tutor,
  tutorPhone: "(11) 95555-0142",
  packageLabel: "Meia diária",
  vaccine: vac(state, label),
  lastVisit: null,
});
const list: PetList = {
  today: "2026-12-15",
  now: "2026-12-15T10:46:00Z",
  allPets: 21,
  tutors: 18,
  page: 1,
  pageSize: 10,
  total: 21,
  counts: { todos: 21, vacina_vencida: 12, vacina_30: 3, vacina_em_dia: 0, vacina_sem_registro: 0, saldo_acabando: 0, sem_pacote: 0 },
  items: [item("p1", "Nina", "Ana Beatriz Lima", "em_dia", "Vacinas em dia"), item("p2", "Fred", "Carlos Menezes", "vencida", "Vacina vencida")],
};

const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");

beforeEach(() => {
  api.pets.mockResolvedValue(list);
  api.ficha.mockResolvedValue({
    petId: "p1",
    summary: "Pequena, 8 kg",
    allergies: "frango",
    vaccines: [],
    vaccine: vac("em_dia", "Vacinas em dia"),
    pack: { name: "Meia diária", left: 8, total: 20, expiresAt: null, mensal: false },
  });
  window.matchMedia = ((q: string) => ({
    matches: q.includes("961"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  // @ts-expect-error volta ao jsdom puro
  delete window.matchMedia;
});

describe("PET-150 · Pets e tutores no computador (ESTILO-A2 06)", () => {
  it("título, subtítulo, botão Novo pet e os dois títulos de coluna do quadro", async () => {
    render(<PetsTutores fichaAoLado />);
    expect(await screen.findByText("21 pets de 18 tutores. Toque num pet para ver a ficha.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Novo pet" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Todos os pets/ }).textContent).toContain("12 com vacina vencida, 3 vencem em 30 dias.");
    expect(screen.getByRole("heading", { name: "Ficha aberta" })).toBeTruthy();
  });

  it("a ficha aberta mostra o primeiro pet, com vacina, pacote, alergia e as duas ações do quadro", async () => {
    render(<PetsTutores fichaAoLado />);
    const ficha = await screen.findByTestId("ficha-aberta");
    await waitFor(() => expect(ficha.textContent).toContain("Alergia: frango"));
    expect(ficha.textContent).toContain("Nina");
    expect(ficha.textContent).toContain("Em dia");
    expect(ficha.textContent).toContain("Meia diária, 12 de 20 usadas");
    expect(ficha.querySelector('a[href^="https://wa.me/55"]')?.textContent).toBe("Avisar o tutor");
    expect(ficha.querySelector('a[href="/app/clientes/ficha/?id=p1"]')?.textContent).toBe("Editar ficha");
  });

  it("tocar noutro pet troca a ficha ao lado, sem sair da tela", async () => {
    render(<PetsTutores fichaAoLado />);
    await screen.findByTestId("ficha-aberta");
    fireEvent.click(screen.getByText("Fred"));
    await waitFor(() => expect(api.ficha).toHaveBeenCalledWith("p2"));
    expect(screen.getByTestId("ficha-aberta").textContent).toContain("Fred");
    expect(push).not.toHaveBeenCalled();
  });

  it("no celular não há ficha ao lado: o cartão abre a ficha em folha", async () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    render(<PetsTutores fichaAoLado />);
    await screen.findByText("Fred");
    expect(screen.queryByTestId("ficha-aberta")).toBeNull();
    fireEvent.click(screen.getByText("Fred"));
    expect(push).toHaveBeenCalledWith("/app/clientes/ficha/?id=p2");
  });

  it("Vacinas (sem fichaAoLado) segue em lista, sem a ficha ao lado nem o título de Pets", async () => {
    render(<PetsTutores initialFilter="vacina_vencida" title="Vacinas" />);
    await screen.findByText("Fred");
    expect(screen.queryByTestId("ficha-aberta")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Ficha aberta" })).toBeNull();
    expect(screen.queryByText(/Toque num pet/)).toBeNull();
  });

  it("filtro ligado: o título segue o chip e há Limpar filtro", async () => {
    render(<PetsTutores fichaAoLado initialFilter="vacina_vencida" />);
    const h = await screen.findByRole("heading", { name: /Vencidas · 21 pets/ });
    expect(h.textContent).not.toContain("Todos os pets");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtro" }));
    expect(await screen.findByRole("heading", { name: /Todos os pets/ })).toBeTruthy();
  });

  it("ficha: aviso de vacina em etiqueta, tutor com telefone clicável e Editar ficha como botão", async () => {
    api.ficha.mockResolvedValue({ petId: "p2", summary: "", allergies: "", vaccines: [], pack: null, vaccine: vac("vencida", "Vacina vencida") });
    render(<PetsTutores fichaAoLado />);
    fireEvent.click(await screen.findByText("Fred"));
    const ficha = await screen.findByTestId("ficha-aberta");
    await waitFor(() => expect(ficha.querySelector("p.cr-pill.danger")?.textContent).toContain("Vacina vencida"));
    expect(ficha.querySelector('a[href^="tel:+55"]')?.textContent).toBe("(11) 95555-0142");
    expect(ficha.querySelector("a.btn.pet-aberta-editar")?.textContent).toBe("Editar ficha");
    expect(css).toMatch(/\.pet-aberta \.btn\.pet-aberta-editar \{\s*min-height: 40px/);
  });

  it("CSS: duas colunas só a partir de 961 px e o pet escolhido fica escuro como no quadro", () => {
    expect(css).toMatch(/@media \(min-width: 961px\) \{\s*\.pets-titulos/);
    expect(css).toMatch(/\.pets-split \.cr-row\.pt\.aberto \{\s*background: var\(--barra\)/);
  });
});

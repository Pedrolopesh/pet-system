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
  counts: { todos: 21, vacina_vencida: 12, vacina_30: 3, saldo_acabando: 0, sem_pacote: 0 },
  items: [item("p1", "Nina", "Ana Beatriz Lima", "em_dia", "Vacinas em dia"), item("p2", "Fred", "Carlos Menezes", "vencida", "Vacina vencida")],
};

const css = readFileSync(join(process.cwd(), "src/styles/design.css"), "utf8");

beforeEach(() => {
  api.pets.mockResolvedValue(list);
  api.ficha.mockResolvedValue({
    petId: "p1",
    summary: "Pequena, 8 kg",
    allergies: "frango",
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
    render(<PetsTutores />);
    expect(await screen.findByText("21 pets de 18 tutores. Toque num pet para ver a ficha.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Novo pet" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Todos os pets/ }).textContent).toContain("12 com vacina vencida, 3 vencem em 30 dias.");
    expect(screen.getByRole("heading", { name: "Ficha aberta" })).toBeTruthy();
  });

  it("a ficha aberta mostra o primeiro pet, com vacina, pacote, alergia e as duas ações do quadro", async () => {
    render(<PetsTutores />);
    const ficha = await screen.findByTestId("ficha-aberta");
    await waitFor(() => expect(ficha.textContent).toContain("Alergia: frango"));
    expect(ficha.textContent).toContain("Nina");
    expect(ficha.textContent).toContain("Vacinas em dia");
    expect(ficha.textContent).toContain("Meia diária, 12 de 20 usadas");
    expect(ficha.querySelector('a[href^="https://wa.me/55"]')?.textContent).toBe("Avisar o tutor");
    expect(ficha.querySelector('a[href="/app/clientes/ficha/?id=p1"]')?.textContent).toBe("Editar ficha");
  });

  it("tocar noutro pet troca a ficha ao lado, sem sair da tela", async () => {
    render(<PetsTutores />);
    await screen.findByTestId("ficha-aberta");
    fireEvent.click(screen.getByText("Fred"));
    await waitFor(() => expect(api.ficha).toHaveBeenCalledWith("p2"));
    expect(screen.getByTestId("ficha-aberta").textContent).toContain("Fred");
    expect(push).not.toHaveBeenCalled();
  });

  it("no celular não há ficha ao lado: o cartão abre a ficha em folha", async () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    render(<PetsTutores />);
    await screen.findByText("Fred");
    expect(screen.queryByTestId("ficha-aberta")).toBeNull();
    fireEvent.click(screen.getByText("Fred"));
    expect(push).toHaveBeenCalledWith("/app/clientes/ficha/?id=p2");
  });

  it("CSS: duas colunas só a partir de 961 px e o pet escolhido fica escuro como no quadro", () => {
    expect(css).toMatch(/@media \(min-width: 961px\) \{\s*\.pets-titulos/);
    expect(css).toMatch(/\.pets-split \.cr-row\.pt\.aberto \{\s*background: var\(--barra\)/);
  });
});

import type { Appointment, Client, ClientDetail, Sale } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BarChart } from "@/components/BarChart";
import { Avatar } from "@/components/ui";

describe("BarChart", () => {
  const points = [
    { day: "2026-11-08", revenue: 10000, sales: 2 },
    { day: "2026-11-10", revenue: 25000, sales: 5 },
  ];
  it("mostra o último dia e troca ao passar o mouse", () => {
    const { container } = render(<BarChart points={points} />);
    expect(container.querySelector(".tip")!.textContent).toContain("R$ 250,00");
    fireEvent.mouseEnter(screen.getByLabelText(/R\$ 100,00/));
    expect(container.querySelector(".tip")!.textContent).toContain("2 vendas");
  });
});

describe("Avatar", () => {
  it("mostra as iniciais", () => {
    const { container } = render(<Avatar name="Ana Beatriz" />);
    expect(container.textContent).toBe("AB");
  });
});

// ---------- PET-90: correção de UX (tela de clientes e agenda do dia) ----------

let types: ("creche" | "petshop" | "clinica")[] = ["creche"];
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "Patas & Cia", isDemo: false, businessTypes: types },
    },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/clientes/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

const pet = (id: string, name: string, species: "cao" | "gato" | "outro" = "cao") => ({
  id,
  name,
  species,
  breed: "",
  pickupAddress: null,
  photoUrl: null,
});
const client = (id: string, name: string, pets: Client["pets"]): Client => ({
  id,
  name,
  phone: "48991007190",
  email: `${id}@exemplo.com`,
  notes: "",
  pickupAddress: "",
  balance: 0,
  pets,
  createdAt: "2026-11-01T12:00:00.000Z",
});
const ANA = client("c1", "Ana Souza", [pet("p1", "Thor"), pet("p2", "Mel", "gato")]);
const BETO = client("c2", "Beto Lima", []);
const CLIENTES: Client[] = [ANA, BETO];
const DETALHE: ClientDetail = {
  ...ANA,
  stats: { purchases: 2, spent: 15_000, lastPurchaseAt: "2026-12-01T10:00:00.000Z" },
};
const VENDAS: Sale[] = [
  {
    id: "v1",
    number: 10,
    at: "2026-12-01T10:00:00.000Z",
    total: 9_000,
    payment: "pix",
    clientId: "c1",
    items: [{ id: "i1", name: "Ração", quantity: 1, unitPrice: 9_000 }],
  } as unknown as Sale,
];

const ATENDIMENTO = {
  id: "a1",
  status: "confirmado",
  startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
  endsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  price: 0,
  notes: "",
  client: { id: "c3", name: "Caio Martins", phone: "" },
  pet: { id: "p9", name: "João Pedro Moreira", species: "cao", breed: "" },
  service: { id: "s1", name: "Banho", serviceLine: "creche", occupiesSlot: true },
  employee: null,
  saleId: null,
  source: "balcao",
  withTransport: false,
  transportPrice: null,
  overCapacity: false,
  overCapacityBy: null,
  overCapacityAt: null,
} satisfies Appointment;

// vi.mock sobe para o topo do arquivo: os mocks vivem em vi.hoisted e os fixtures só
// são lidos dentro das implementações (quando a chamada já pode acessar o arquivo todo).
const mocks = vi.hoisted(() => ({
  clientsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), supportCount: vi.fn() },
  agendaApi: { list: vi.fn() },
}));
mocks.clientsApi.list.mockImplementation(async (_q?: string) => CLIENTES);
mocks.clientsApi.get.mockImplementation(async () => DETALHE);
mocks.clientsApi.create.mockImplementation(
  async (body: Record<string, unknown>) =>
    ({ ...body, id: "c9", createdAt: new Date().toISOString(), email: "", notes: "" }) as unknown as Client,
);
mocks.clientsApi.update.mockImplementation(
  async (id: string, body: Record<string, unknown>) =>
    ({ ...body, id, createdAt: "", phone: "", email: "" }) as unknown as Client,
);
mocks.clientsApi.remove.mockImplementation(async () => undefined);
mocks.clientsApi.supportCount.mockImplementation(async () => ({ conversations: 0 }));
mocks.agendaApi.list.mockImplementation(async () => [ATENDIMENTO]);
const clientsApi = mocks.clientsApi;
const agendaApi = mocks.agendaApi;
vi.mock("@/lib/api", () => ({
  clientsApi: mocks.clientsApi,
  agendaApi: mocks.agendaApi,
  salesApi: { list: vi.fn(async () => ({ items: VENDAS, total: 1, page: 1, pageSize: 10 })) },
  notesApi: { list: vi.fn(async () => []), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  noticesApi: { list: vi.fn(async () => []), send: vi.fn() },
  reportsApi: {
    dashboard: vi.fn(async () => ({
      today: { revenue: 0, sales: 0 },
      month: { revenue: 0, sales: 0, averageTicket: 0 },
      clients: 2,
      lowStock: [],
      last14Days: [],
      recentSales: [],
    })),
  },
  clinicApi: { due: vi.fn(async () => []) },
}));

// O jsdom ainda não tem <dialog>.showModal(): o suficiente para abrir e fechar.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { ClientsBoard } from "@/components/app/ClientsBoard";
import DashboardPage from "@/app/app/page";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  vi.clearAllMocks();
});

describe("PET-90: a tela de clientes é uma busca com uma lista só de pets", () => {
  it("uma linha por pet com tutor e telefone, 0 cartões de tutor e a contagem no pé", async () => {
    render(<ClientsBoard />);
    // Ana tem 2 pets (2 linhas) e Beto não tem pet (1 linha); nenhum cartão de tutor sobra
    const rows = await screen.findAllByRole("button", { name: /^Abrir / });
    expect(rows).toHaveLength(3);
    expect(document.querySelectorAll(".client")).toHaveLength(0);
    // a linha do pet mostra o pet, o tutor e o telefone mascarado
    const linhaThor = rows[0]!.closest(".client-row")!;
    expect(linhaThor.textContent).toContain("Thor");
    expect(linhaThor.textContent).toContain("Ana Souza");
    expect(linhaThor.textContent).toContain("(48) 99100-7190");
    // tutor sem pet continua na lista
    expect(screen.getByRole("button", { name: "Abrir Beto Lima" })).toBeTruthy();
    // contagem: pets de tutores
    expect(screen.getByText("Mostrando 2 pets de 2 tutores")).toBeTruthy();
  });

  it("a busca vai ao servidor com espera de 250 ms e o termo vai inteiro (a API limpa a máscara)", async () => {
    render(<ClientsBoard />);
    await screen.findAllByRole("button", { name: /^Abrir / });
    // os relógios falsos só depois da primeira carga: dentro deles não se espera promessas
    vi.useFakeTimers();
    try {
      vi.mocked(clientsApi.list).mockClear();
      fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "(48) 99100-719" } });
      // antes dos 250 ms nada é pedido ao servidor
      act(() => {
        vi.advanceTimersByTime(249);
      });
      expect(clientsApi.list).not.toHaveBeenCalled();
      // aos 250 ms a busca sai com o termo digitado
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(clientsApi.list).toHaveBeenCalledWith("(48) 99100-719");
    } finally {
      vi.useRealTimers();
    }
  });

  it("'Abrir' abre o modal do tutor com contato, pets e últimas compras; apagar pede confirmação", async () => {
    render(<ClientsBoard />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Ana Souza, pet Thor" }));
    const modal = await screen.findByRole("dialog", { name: "Ana Souza" });
    // telefone e e-mail ficam no mesmo parágrafo do modal
    expect(within(modal).getByText(/\(48\) 99100-7190 · c1@exemplo\.com/)).toBeTruthy();
    expect(within(modal).getByText("Thor")).toBeTruthy();
    expect(within(modal).getByText("Ração")).toBeTruthy(); // últimas compras
    // apagar passa pela confirmação e só então chama a API
    fireEvent.click(within(modal).getByRole("button", { name: /Apagar/ }));
    expect(await within(modal).findByText(/Apagar Ana Souza e os pets\?/)).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(clientsApi.remove).toHaveBeenCalledWith("c1", false));
  });

  it("editar continua abrindo o formulário com os dados do tutor", async () => {
    render(<ClientsBoard />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Ana Souza, pet Thor" }));
    const modal = await screen.findByRole("dialog", { name: "Ana Souza" });
    fireEvent.click(within(modal).getByRole("button", { name: /Editar/ }));
    expect(await screen.findByRole("dialog", { name: "Editar cliente" })).toBeTruthy();
    expect((screen.getByLabelText("Nome do tutor") as HTMLInputElement).value).toBe("Ana Souza");
  });

  it("a mesma tela funciona em loja só pet shop ou só clínica", async () => {
    for (const shop of [["petshop"], ["clinica"]] as ("petshop" | "clinica")[][]) {
      types = shop;
      const { unmount } = render(<ClientsBoard />);
      expect(await screen.findByRole("button", { name: "Abrir Ana Souza, pet Thor" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Novo cliente" })).toBeTruthy();
      unmount();
    }
  });

  it("na largura mais estreita o texto não corta no meio e o alvo 'Abrir' tem 44 px ou mais", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    // quebra só em fronteira de palavra na tabela de clientes
    expect(css).toMatch(/\.client-row :is\(strong, small\) \{\s*overflow-wrap: normal;\s*word-break: normal;/);
    // alvo de clique da lista com 44 px ou mais (PET-71)
    expect(css).toMatch(/\.client-row \.abrir \{\s*min-height: 44px;\s*\}/);
    // no celular a linha vira duas linhas com o botão à direita
    expect(css).toMatch(/"pet btn"\s*"tutor btn"/);
  });
});

describe("PET-90: a agenda do dia lê em duas linhas no celular", () => {
  it("hora e nome do pet na primeira linha, tutor e serviço na segunda, status à direita", async () => {
    types = ["petshop"];
    localStorage.setItem("petsystem.guide.hidden", "1");
    render(<DashboardPage />);
    await screen.findByRole("heading", { name: "Próximos atendimentos" });
    const item = document.querySelector(".next-list li")!;
    // o nome do pet fica inteiro na primeira linha, sem dividir com o tutor
    expect(item.querySelector(".who strong")!.textContent).toBe("João Pedro Moreira");
    // tutor e serviço na segunda linha
    expect(item.querySelector(".who small")!.textContent).toBe("Caio Martins · Banho");
    // status alinhado à direita no fim do item
    expect(item.querySelector(".badge")!.textContent).toBe("Confirmado");
  });

  it("a quebra é só em fronteira de palavra e no celular o item mantém 2 linhas", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/app.css"), "utf8");
    expect(css).toMatch(
      /\.dash \.next-list \.who strong,\s*\.dash \.next-list \.who small \{\s*overflow-wrap: normal;\s*word-break: normal;/,
    );
    expect(css).toMatch(
      /@media \(max-width: 640px\) \{\s*\.dash \.next-list li \{\s*grid-template-columns: auto minmax\(0, 1fr\) auto;/,
    );
  });
});

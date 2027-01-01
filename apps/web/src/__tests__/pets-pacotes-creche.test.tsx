import type { Pacotes, PetList } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: {
      user: { name: "Marina Costa", role: "dono" },
      shop: { name: "CTD", isDemo: false, businessTypes: ["creche"] },
    },
    can: () => true,
  }),
}));
const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(""), useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));

const api = vi.hoisted(() => ({
  pets: vi.fn(),
  pacotes: vi.fn(),
  sellPackage: vi.fn(),
  vagasPet: vi.fn(),
  busca: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ crecheApi: api, clientsApi: { create: vi.fn() }, clinicApi: { updateHealth: vi.fn() } }));

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

import { renderToStaticMarkup } from "react-dom/server";
import { PetPortrait } from "@/components/design";
import { PacotesCreche } from "@/components/creche/Pacotes";
import { PetsTutores } from "@/components/creche/PetsTutores";

const vac = (state: "em_dia" | "vencida", label: string) => ({ state, label, vaccine: null, dueDay: null, days: null });
const list: PetList = {
  today: "2026-12-15",
  now: "2026-12-15T10:46:00Z",
  allPets: 48,
  tutors: 41,
  page: 1,
  pageSize: 10,
  total: 48,
  counts: { todos: 48, vacina_vencida: 1, vacina_30: 5, vacina_em_dia: 0, vacina_sem_registro: 0, saldo_acabando: 4, sem_pacote: 3 },
  items: [
    {
      petId: "p1",
      name: "Thor",
      breed: "Golden",
      species: "cao",
      ageText: "3 anos",
      tutorName: "Lucas Andrade",
      tutorPhone: "(11) 99120-4410",
      packageLabel: "8 diárias · saldo 3",
      vaccine: vac("vencida", "Antirrábica vencida"),
      lastVisit: "2026-12-11",
    },
    {
      petId: "p2",
      name: "Nina",
      breed: "Border collie",
      species: "gato",
      ageText: "5 anos",
      tutorName: "Felipe Ramos",
      tutorPhone: "(11) 97455-6620",
      packageLabel: null,
      vaccine: vac("em_dia", "Vacinas em dia"),
      lastVisit: "2026-12-15",
    },
  ],
};

beforeEach(() => {
  api.pets.mockResolvedValue(list);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Pets e tutores (FigCraft PET-23, tela 05)", () => {
  it("mostra a contagem de cada filtro, o saldo, a vacina e a última visita", async () => {
    render(<PetsTutores />);
    expect(await screen.findByText("48 pets de 41 tutores", { exact: false })).toBeTruthy();
    const filtros = screen.getByRole("group", { name: "Filtros" });
    expect(within(filtros).getByRole("button", { name: /Vencidas/ }).textContent).toContain("1");
    expect(within(filtros).getByRole("button", { name: /Sem pacote/ }).textContent).toContain("3");
    expect(screen.getByText("8 diárias · saldo 3")).toBeTruthy();
    expect(screen.getByText("Sem pacote", { selector: "i" })).toBeTruthy();
    expect(screen.getByText("Antirrábica vencida")).toBeTruthy();
    expect(screen.getByText("Hoje")).toBeTruthy();
    expect(screen.getByText("11/12")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Abrir" })[0]!.getAttribute("href")).toBe("/app/clientes/ficha/?id=p1");
  });

  it("PET-142: cada pet é um cartão com a ilustração dele e tocar em qualquer ponto abre a ficha", async () => {
    render(<PetsTutores />);
    await screen.findByText("Thor");
    const cartoes = document.querySelectorAll(".cr-row.pt.pet-card");
    expect(cartoes).toHaveLength(2);
    expect(cartoes[0]!.querySelector("svg.pet-portrait")?.getAttribute("aria-label")).toBe("Retrato de Thor");
    fireEvent.click(screen.getByText("Lucas Andrade"));
    expect(push).toHaveBeenLastCalledWith("/app/clientes/ficha/?id=p1");
    fireEvent.click(screen.getByText("Border collie, 5 anos"));
    expect(push).toHaveBeenLastCalledWith("/app/clientes/ficha/?id=p2");
  });

  it("PET-142: o retrato usa a espécie do pet (a gata Nina não vira cachorro)", async () => {
    render(<PetsTutores />);
    await screen.findByText("Nina");
    const cartao = (nome: string) => Array.from(document.querySelectorAll(".cr-row.pt.pet-card")).find((c) => c.textContent?.includes(nome))!;
    const feito = (nome: string) => cartao(nome).querySelector("svg.pet-portrait")!.innerHTML;
    const esperado = (nome: string, id: string, species: string, breed?: string) => renderToStaticMarkup(<PetPortrait name={nome} id={id} species={species} breed={breed} />);
    expect(esperado("Nina", "p2", "gato", "Border collie")).toContain(feito("Nina"));
    expect(esperado("Thor", "p1", "cao", "Golden")).toContain(feito("Thor"));
    expect(esperado("Nina", "p2", "gato")).not.toBe(esperado("Nina", "p2", "cao"));
  });

  it("PET-142: o aviso de vacina vencida é etiqueta com ícone", async () => {
    render(<PetsTutores />);
    const etiqueta = (await screen.findByText("Antirrábica vencida")).closest("i")!;
    expect(etiqueta.className).toContain("danger");
    expect(etiqueta.querySelector("svg")).toBeTruthy();
  });

  it("trocar o filtro pede a lista de novo com o filtro escolhido", async () => {
    render(<PetsTutores />);
    fireEvent.click(await screen.findByRole("button", { name: /Saldo acabando/ }));
    await waitFor(() => expect(api.pets).toHaveBeenLastCalledWith("", "saldo_acabando", 1));
  });

  it("Cadastrar pet avisa o que falta antes de salvar", async () => {
    render(<PetsTutores />);
    fireEvent.click(await screen.findByRole("button", { name: "Novo pet" }));
    const drawer = await screen.findByRole("dialog", { name: "Cadastrar pet" });
    fireEvent.click(within(drawer).getByRole("button", { name: "Salvar pet" }));
    expect(await within(drawer).findByText("Faltam 3 itens para salvar")).toBeTruthy();
  });

  it("PET-246: com 1 item faltando o aviso diz 'Falta 1 item para salvar' e a gaveta é modal no celular", async () => {
    render(<PetsTutores />);
    fireEvent.click(await screen.findByRole("button", { name: "Novo pet" }));
    const drawer = await screen.findByRole("dialog", { name: "Cadastrar pet" });
    expect(drawer.className).toContain("sheet");
    const box = (label: RegExp) => within(drawer).getByText(label).closest("label")!.querySelector("input")!;
    fireEvent.change(box(/Nome do pet/), { target: { value: "Pipoca" } });
    fireEvent.change(box(/Nome do tutor/), { target: { value: "Cris" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "Salvar pet" }));
    expect(await within(drawer).findByText("Falta 1 item para salvar")).toBeTruthy();
  });

  it("PET-153: nascimento em mês futuro é recusado antes de criar tutor e pet", async () => {
    const { clientsApi } = await import("@/lib/api");
    render(<PetsTutores />);
    fireEvent.click(await screen.findByRole("button", { name: "Novo pet" }));
    const drawer = await screen.findByRole("dialog", { name: "Cadastrar pet" });
    const box = (label: RegExp) => within(drawer).getByText(label).closest("label")!.querySelector("input")!;
    fireEvent.change(box(/Nome do pet/), { target: { value: "Pipoca" } });
    fireEvent.change(box(/Nome do tutor/), { target: { value: "Cris" } });
    fireEvent.change(box(/Telefone/), { target: { value: "(48) 99999-1111" } });
    fireEvent.change(box(/Nascimento/), { target: { value: "2099-05" } });
    expect(within(drawer).getByRole("alert").textContent).toMatch(/nascimento ainda não chegou/);
    fireEvent.click(within(drawer).getByRole("button", { name: "Salvar pet" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/ainda não chegou/), "error"));
    expect(clientsApi.create).not.toHaveBeenCalled();
  });
});

describe("Pacotes (FigCraft PET-23, tela 07)", () => {
  const pk: Pacotes = {
    today: "2026-12-15",
    now: "2026-12-15T10:46:00Z",
    activeCount: 46,
    types: [
      { productId: "d", name: "Diária", price: 9500, days: 1, validityDays: null, kind: "diaria", pets: 6 },
      { productId: "a", name: "4 diárias", price: 34000, days: 4, validityDays: 30, kind: "pacote", pets: 9 },
    ],
    balances: [
      {
        petId: "p3",
        petName: "Fred",
        tutorName: "Carlos Melo",
        packageName: "4 diárias",
        left: 0,
        total: 4,
        expiresAt: null,
        state: "zerado",
      },
      {
        petId: "p1",
        petName: "Thor",
        tutorName: "Lucas Andrade",
        packageName: "8 diárias",
        left: 3,
        total: 8,
        expiresAt: null,
        state: "ok",
      },
    ],
  };
  it("lista os tipos e o saldo de cada pet, com aviso de quem está sem saldo", async () => {
    api.pacotes.mockResolvedValue(pk);
    render(<PacotesCreche />);
    expect(await screen.findByText("Sem saldo")).toBeTruthy();
    expect(screen.getByText("Diária avulsa")).toBeTruthy();
    expect(screen.getByText("9 pets usam")).toBeTruthy();
    expect(screen.getByText("0 de 4")).toBeTruthy();
    expect(screen.getByText("3 de 8")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Para renovar/ }));
    expect(screen.queryByText("3 de 8")).toBeNull();
  });

  it("renovar abre a gaveta com o pet certo e vende pelo preço do pacote", async () => {
    api.pacotes.mockResolvedValue(pk);
    api.vagasPet.mockResolvedValue({
      petId: "p3",
      petName: "Fred",
      breed: "Beagle",
      tutorName: "Carlos Melo",
      packageLabel: "",
    });
    api.sellPackage.mockResolvedValue({ saleId: "s1", petName: "Fred", available: 4 });
    render(<PacotesCreche />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Renovar pacote" }))[0]!);
    const drawer = await screen.findByRole("dialog", { name: "Vender ou renovar pacote" });
    expect(await within(drawer).findByText(/Fred · Beagle/)).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: /Confirmar venda · R\$\s?340,00/ }));
    await waitFor(() =>
      expect(api.sellPackage).toHaveBeenCalledWith({ petId: "p3", productId: "a", price: null, courtesy: false, payment: "pix", paymentStatus: "pago" }),
    );
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Pacote vendido. Fred agora tem saldo de 4 diárias.", "ok"));
  });

  it("07b: botão principal abre o painel, mostra validade do tipo, saldo novo e anota 'A receber' (PET-183)", async () => {
    api.pacotes.mockResolvedValue(pk);
    api.vagasPet.mockResolvedValue({ petId: "p1", petName: "Thor", breed: "Golden", tutorName: "Lucas Andrade", packageLabel: "" });
    api.sellPackage.mockResolvedValue({ saleId: "s1", petName: "Thor", available: 7, previous: 3, expiresAt: "2027-01-14" });
    render(<PacotesCreche />);
    fireEvent.click(await screen.findByRole("button", { name: "Vender ou renovar pacote" }));
    const drawer = await screen.findByRole("dialog", { name: "Vender ou renovar pacote" });
    for (const t of ["Pacote", "Vale até", "Valor cobrado", "Pagamento", "Já pagou", "A receber"])
      expect(within(drawer).getAllByText(t).length).toBeGreaterThan(0);
    expect(within(drawer).getByText("Pix, cartão ou dinheiro")).toBeTruthy();
    expect(within(drawer).getByText("Fica anotado no pacote")).toBeTruthy();
  });

  it("07b: renovar um pet com saldo 3 mostra 3 → 7 e envia 'A receber' sem mexer no valor", async () => {
    api.pacotes.mockResolvedValue({
      ...pk,
      balances: pk.balances.map((b) => (b.petId === "p1" ? { ...b, state: "acabando" as const } : b)),
    });
    api.vagasPet.mockResolvedValue({ petId: "p1", petName: "Thor", breed: "Golden", tutorName: "Lucas Andrade", packageLabel: "" });
    api.sellPackage.mockResolvedValue({ saleId: "s1", petName: "Thor", available: 7, previous: 3, expiresAt: "2027-01-14" });
    render(<PacotesCreche />);
    const renew = await screen.findAllByRole("button", { name: "Renovar pacote" });
    fireEvent.click(renew[renew.length - 1]!);
    const drawer = await screen.findByRole("dialog", { name: "Vender ou renovar pacote" });
    await within(drawer).findByText(/Thor · Golden/);
    expect(within(drawer).getByTestId("saldo-novo").textContent).toMatch(/3\s*→\s*7 diárias/);
    fireEvent.click(within(drawer).getByLabelText(/A receber/));
    fireEvent.click(within(drawer).getByRole("button", { name: /Confirmar venda · R\$\s?340,00/ }));
    await waitFor(() =>
      expect(api.sellPackage).toHaveBeenCalledWith({ petId: "p1", productId: "a", price: null, courtesy: false, payment: "pix", paymentStatus: "a_receber" }),
    );
  });

  it("07b: 'Já pagou' mantém a forma de pagamento escolhida e a envia na venda", async () => {
    api.pacotes.mockResolvedValue(pk);
    api.vagasPet.mockResolvedValue({ petId: "p3", petName: "Fred", breed: "Beagle", tutorName: "Carlos Melo", packageLabel: "" });
    api.sellPackage.mockResolvedValue({ saleId: "s1", petName: "Fred", available: 4, previous: 0, expiresAt: "2027-01-14" });
    render(<PacotesCreche />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Renovar pacote" }))[0]!);
    const drawer = await screen.findByRole("dialog", { name: "Vender ou renovar pacote" });
    await within(drawer).findByText(/Fred · Beagle/);
    fireEvent.click(within(drawer).getByRole("button", { name: "Dinheiro" }));
    fireEvent.click(within(drawer).getByRole("button", { name: /Confirmar venda/ }));
    await waitFor(() =>
      expect(api.sellPackage).toHaveBeenCalledWith({ petId: "p3", productId: "a", price: null, courtesy: false, payment: "dinheiro", paymentStatus: "pago" }),
    );
  });

  it("valor apagado ou zerado não vende: pede o valor ou a cortesia (PET-153)", async () => {
    api.pacotes.mockResolvedValue(pk);
    api.vagasPet.mockResolvedValue({ petId: "p3", petName: "Fred", breed: "Beagle", tutorName: "Carlos Melo", packageLabel: "" });
    api.sellPackage.mockResolvedValue({ saleId: "s1", petName: "Fred", available: 4 });
    render(<PacotesCreche />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Renovar pacote" }))[0]!);
    const drawer = await screen.findByRole("dialog", { name: "Vender ou renovar pacote" });
    await within(drawer).findByText(/Fred · Beagle/);
    fireEvent.change(within(drawer).getByDisplayValue("340,00"), { target: { value: "" } });
    expect(within(drawer).getByRole("alert").textContent).toMatch(/zerado.*Cortesia/);
    expect(api.sellPackage).not.toHaveBeenCalled();
    fireEvent.click(within(drawer).getByRole("checkbox"));
    fireEvent.click(within(drawer).getByRole("button", { name: /Confirmar venda/ }));
    await waitFor(() =>
      expect(api.sellPackage).toHaveBeenCalledWith({ petId: "p3", productId: "a", price: null, courtesy: true, payment: "pix", paymentStatus: "pago" }),
    );
  });
});

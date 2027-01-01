import type { PetFicha } from "@petsystem/contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const base: PetFicha = {
  petId: "pet-1",
  name: "Nina",
  breed: "Border collie",
  species: "gato",
  size: null,
  summary: "Border collie, fêmea, 4 anos",
  allergies: "",
  vaccine: { state: "vencida", label: "Vencida", vaccine: "Antirrábica", dueDay: "2026-12-01", days: -10 },
  tutor: { id: "tutor-1", name: "Fernanda Castro", phone: "(11) 99120-4410", email: "" },
  pickup: { own: null, tutor: "Rua A, 1", effective: "Rua A, 1", missing: false },
  authorized: [],
  pack: null,
  vaccines: [],
  visits: [],
  visitsSummary: "0 visitas neste mês",
} as PetFicha;

let current = base;
const editPet = vi.fn(async (_id: string, body: Record<string, unknown>) => {
  // Como a API: só muda o que veio na requisição.
  current = {
    ...current,
    name: (body.name as string | undefined) ?? current.name,
    breed: (body.breed as string | undefined) ?? current.breed,
    species: (body.species as PetFicha["species"] | undefined) ?? current.species,
    size: "size" in body ? ((body.size ?? null) as PetFicha["size"]) : current.size,
    tutor: {
      ...current.tutor,
      name: (body.tutorName as string | undefined) ?? current.tutor.name,
      phone: body.tutorPhone ? "(11) 97777-6666" : current.tutor.phone,
    },
  };
  return current;
});
const addAuthorized = vi.fn(async () => current);

vi.mock("@/lib/api", () => ({
  crecheApi: {
    ficha: () => Promise.resolve(current),
    editPet: (id: string, b: Record<string, unknown>) => editPet(id, b),
    addAuthorized: () => addAuthorized(),
  },
  clinicApi: {},
}));
const toast = vi.fn();
vi.mock("@/lib/toast", () => ({ useToast: () => toast }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("id=pet-1"),
  useRouter: () => ({ replace: vi.fn() }),
}));

import { FichaPet } from "@/components/creche/FichaPet";
import { PetPortrait } from "@/components/design";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  current = base;
  editPet.mockClear();
  addAuthorized.mockClear();
  toast.mockClear();
});

const field = (scope: HTMLElement, label: RegExp) =>
  within(scope).getByText(label).closest("label")!.querySelector("input,select") as HTMLInputElement;

describe("PET-246 · ficha do pet", () => {
  it("Editar ficha grava os 6 campos e a ficha mostra os valores novos sem recarregar", async () => {
    render(<FichaPet />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar ficha" }));
    const d = await screen.findByRole("dialog", { name: "Editar ficha" });
    fireEvent.change(field(d, /Nome do pet/), { target: { value: "Ninoca" } });
    fireEvent.change(field(d, /Raça/), { target: { value: "Siamês" } });
    fireEvent.change(field(d, /Espécie/), { target: { value: "outro" } });
    fireEvent.change(field(d, /Porte/), { target: { value: "pequeno" } });
    fireEvent.change(field(d, /Nome do tutor/), { target: { value: "Fê Castro" } });
    fireEvent.change(field(d, /Telefone do tutor/), { target: { value: "(11) 97777-6666" } });
    fireEvent.click(within(d).getByRole("button", { name: "Salvar ficha" }));
    await waitFor(() =>
      expect(editPet).toHaveBeenCalledWith("pet-1", {
        name: "Ninoca",
        breed: "Siamês",
        species: "outro",
        size: "pequeno",
        tutorName: "Fê Castro",
        tutorPhone: "11977776666",
      }),
    );
    expect(await screen.findByText("Fê Castro")).toBeTruthy();
    expect(screen.getByText("(11) 97777-6666")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /Ninoca/ })).toBeTruthy();
    expect(toast).toHaveBeenCalledWith("Ficha atualizada.", "ok");
  });

  it("Editar ficha: 1 campo faltando diz 'Falta 1 item', 2 dizem 'Faltam 2 itens', e nada é enviado", async () => {
    render(<FichaPet />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar ficha" }));
    const d = await screen.findByRole("dialog", { name: "Editar ficha" });
    fireEvent.change(field(d, /Nome do pet/), { target: { value: "" } });
    fireEvent.click(within(d).getByRole("button", { name: "Salvar ficha" }));
    expect(await within(d).findByText("Falta 1 item para salvar")).toBeTruthy();
    fireEvent.change(field(d, /Telefone do tutor/), { target: { value: "123456789" } });
    expect(await within(d).findByText("Faltam 2 itens para salvar")).toBeTruthy();
    expect(editPet).not.toHaveBeenCalled();
  });

  it("tutor sem telefone: editar só a raça salva e manda só a raça", async () => {
    current = { ...base, tutor: { ...base.tutor, phone: "" } };
    render(<FichaPet />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar ficha" }));
    const d = await screen.findByRole("dialog", { name: "Editar ficha" });
    fireEvent.change(field(d, /Raça/), { target: { value: "Siamês" } });
    fireEvent.click(within(d).getByRole("button", { name: "Salvar ficha" }));
    await waitFor(() => expect(editPet).toHaveBeenCalledWith("pet-1", { breed: "Siamês" }));
    expect(within(d).queryByText(/para salvar/)).toBeNull();
  });

  it("'Atualizar vacina' abre com o nome da vacina vencida preenchido (e editável)", async () => {
    render(<FichaPet />);
    fireEvent.click(await screen.findByRole("button", { name: "Atualizar vacina" }));
    const d = await screen.findByRole("dialog", { name: "Adicionar vacina" });
    expect(field(d, /Vacina \*/).value).toBe("Antirrábica");
    fireEvent.change(field(d, /Vacina \*/), { target: { value: "V10" } });
    expect(field(d, /Vacina \*/).value).toBe("V10");
  });

  it("o retrato da ficha é o mesmo da lista (recebe a espécie)", async () => {
    render(<FichaPet />);
    await screen.findByRole("button", { name: "Editar ficha" });
    const feito = document.querySelector(".cr-ficha-head svg.pet-portrait")!.innerHTML;
    const lista = renderToStaticMarkup(<PetPortrait name="Nina" id="pet-1" species="gato" breed="Border collie" size={64} />);
    expect(lista).toContain(feito);
  });

  it("telefone da pessoa autorizada: 9 dígitos é recusado; vazio, 10 e 11 passam", async () => {
    render(<FichaPet />);
    fireEvent.click(await screen.findByRole("button", { name: "+ Adicionar pessoa" }));
    const d = await screen.findByRole("dialog", { name: "Adicionar pessoa autorizada" });
    fireEvent.change(field(d, /Nome e parentesco/), { target: { value: "Camila" } });
    const save = within(d).getByRole("button", { name: "Salvar pessoa" }) as HTMLButtonElement;
    const phone = field(d, /Telefone/);
    fireEvent.change(phone, { target: { value: "119888877" } });
    expect(save.disabled).toBe(true);
    expect(within(d).getByRole("alert").textContent).toMatch(/10 ou 11 dígitos/);
    for (const ok of ["", "1133334444", "(11) 98888-7777"]) {
      fireEvent.change(phone, { target: { value: ok } });
      expect(save.disabled).toBe(false);
    }
  });
});

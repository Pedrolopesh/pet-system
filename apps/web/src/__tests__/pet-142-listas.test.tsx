import type { Appointment, AppointmentStatus, ServiceLine } from "@petsystem/contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({
    me: { user: { name: "Marina", role: "dono" }, shop: { name: "CTD", isDemo: false, businessTypes: ["creche"], opensAt: "08:00", closesAt: "19:00" } },
    can: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({ useToast: () => vi.fn() }));

const appt = (id: string, hour: number, petId: string, name: string, species: "cao" | "gato", line: ServiceLine): Appointment => {
  const t = new Date();
  const start = new Date(t.getFullYear(), t.getMonth(), t.getDate(), hour, 0);
  return {
    id,
    status: "confirmado" as AppointmentStatus,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 3_600_000).toISOString(),
    price: 0,
    notes: "",
    client: { id: "c1", name: "Ana Souza", phone: "" },
    pet: { id: petId, name, species, breed: "" },
    service: { id: `s${id}`, name: "Diária", serviceLine: line, occupiesSlot: false, serviceKind: line === "creche" ? "banho" : null },
    employee: null,
    saleId: null,
    source: "balcao",
    withTransport: false,
    transportPrice: null,
    overCapacity: false,
    overCapacityBy: null,
    overCapacityAt: null,
  };
};
const LIST = [appt("1", 9, "p1", "Thor", "cao", "creche"), appt("2", 10, "p2", "Mimi", "gato", "creche"), appt("3", 11, "p3", "Bidu", "cao", "transporte")];

vi.mock("@/lib/api", () => ({
  agendaApi: { list: vi.fn(async () => LIST) },
  employeesApi: { list: vi.fn(async () => []) },
  productsApi: { list: vi.fn(async () => []) },
  clientsApi: { list: vi.fn(async () => []) },
  crecheApi: {
    turmas: vi.fn(async () => ({ day: "", daycare: { used: 0, limit: 25 }, turmas: [], semTurma: [], hotel: { used: 0, limit: 6, pets: [] } })),
  },
}));

import { AgendaBoard } from "@/components/app/AgendaBoard";
import { PetPortrait, portraitKind } from "@/components/design";

afterEach(cleanup);

describe("PET-142: agenda com a ilustração do pet", () => {
  it("cada cartão do dia e da grade mostra o retrato do próprio pet", async () => {
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".col .appt").length).toBe(3));
    for (const nome of ["Thor", "Mimi", "Bidu"]) {
      // um retrato na grade e outro na lista do dia
      const grade = Array.from(container.querySelectorAll(".col .appt")).filter((el) => el.textContent?.includes(nome));
      expect(grade).toHaveLength(1);
      expect(grade[0]!.querySelector(`svg.pet-portrait[aria-label="Retrato de ${nome}"]`)).toBeTruthy();
      const lista = Array.from(container.querySelectorAll(".day-list li")).filter((el) => el.textContent?.includes(nome));
      expect(lista).toHaveLength(1);
      expect(lista[0]!.querySelector(`svg.pet-portrait[aria-label="Retrato de ${nome}"]`)).toBeTruthy();
    }
  });

  const esperado = (nome: string, id: string, species: string) => renderToStaticMarkup(<PetPortrait name={nome} id={id} species={species} size={1} />);
  const miolo = (html: string) => html.slice(html.indexOf(">") + 1, html.lastIndexOf("</svg>"));

  it("o retrato é o do quadro: espécie e id certos (a gata Mimi não vira cachorro)", async () => {
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".col .appt").length).toBe(3));
    for (const [nome, id, esp] of [["Thor", "p1", "cao"], ["Mimi", "p2", "gato"], ["Bidu", "p3", "cao"]] as const) {
      for (const area of [".col", ".day-list"]) {
        const svg = container.querySelector(`${area} svg.pet-portrait[aria-label="Retrato de ${nome}"]`)!;
        expect(svg.innerHTML).toBe(miolo(esperado(nome, id, esp)));
      }
    }
    expect(miolo(esperado("Mimi", "p2", "gato"))).not.toBe(miolo(esperado("Mimi", "p2", "cao")));
  });

  it("na visão Semana, cada cartão (creche e van) tem o retrato do pet", async () => {
    const { container, getByRole } = render(<AgendaBoard />);
    fireEvent.click(getByRole("button", { name: "Semana" }));
    await waitFor(() => expect(container.querySelectorAll(".week-day .appt").length).toBe(3));
    for (const [nome, id, esp] of [["Thor", "p1", "cao"], ["Mimi", "p2", "gato"], ["Bidu", "p3", "cao"]] as const) {
      const cartao = Array.from(container.querySelectorAll(".week-day .appt")).find((c) => c.textContent?.includes(nome))!;
      expect(cartao.querySelector("svg.pet-portrait")!.innerHTML).toBe(miolo(esperado(nome, id, esp)));
    }
  });

  it("a ilustração segue a espécie antes da raça: coelho tem desenho de coelho e espécie sem desenho ganha a pata, nunca um cão", () => {
    const html = (props: { species?: string; breed?: string }) => renderToStaticMarkup(<PetPortrait name="Chico" id="x" {...props} />);
    expect(portraitKind("outro", "Coelho")).toBe("coelho");
    expect(portraitKind(undefined, "Coelho anão")).toBe("coelho");
    expect(portraitKind("outro", "")).toBe("pata");
    expect(portraitKind("cao", "Coelho")).toBeNull();
    expect(portraitKind("gato", "")).toBeNull();
    expect(html({ species: "outro", breed: "Coelho" })).toContain('data-kind="coelho"');
    expect(html({ species: "outro", breed: "Papagaio" })).toContain('data-kind="pata"');
    expect(html({ species: "cao", breed: "Golden" })).not.toContain("data-kind");
  });

  it("o cartão do atendimento mostra o tutor e o status em etiqueta (Concluído)", async () => {
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".col .appt").length).toBe(3));
    const thor = Array.from(container.querySelectorAll(".col .appt")).find((c) => c.textContent?.includes("Thor"))!;
    expect(thor.querySelector(".cs-tutor")?.textContent).toBe("Tutor: Ana Souza");
    expect(thor.querySelector(".cs-nota")?.textContent).toBe("Confirmado");
  });

  it("CSS: selo numa linha só, neutro com contorno, texto da agenda de 13 px, tutor do cartão do celular abaixo do pet", () => {
    const cs = readFileSync(join(__dirname, "../styles/card-servico.css"), "utf8");
    const planta = readFileSync(join(__dirname, "../styles/planta.css"), "utf8");
    const creche = readFileSync(join(__dirname, "../styles/creche.css"), "utf8");
    expect(cs).toMatch(/\.cr-row\.pt \.cr-pill \{[^}]*display: inline-flex;[^}]*white-space: nowrap;/);
    expect(cs).toMatch(/\.cr-pill:not\(\.ok\):not\(\.danger\):not\(\.warn\):not\(\.info\) \{[^}]*border: 1px solid var\(--line\);/);
    expect(cs).toMatch(/\.cs\[data-tamanho="semana"\] \.cs-situacao,\s*\.cs\[data-tamanho="semana"\] \.cs-tutor \{\s*font-size: 13px;/);
    expect(creche).toContain("minmax(0, 1.1fr) 200px 90px 72px");
    expect(planta).toMatch(/span:nth-child\(2\) strong::before \{\s*content: "Tutor: ";/);
    expect(planta).toMatch(/span:nth-child\(2\) small \{\s*display: inline;/);
    expect(cs).toMatch(/\.lugares-chip \{[^}]*min-height: 40px;/);
  });

  it("CSS (320 px e semana): etiqueta e retrato empilhados, retrato fora do texto, cartão da semana ancora o retrato", () => {
    const cs = readFileSync(join(__dirname, "../styles/card-servico.css"), "utf8");
    const app = readFileSync(join(__dirname, "../styles/app.css"), "utf8");
    expect(cs).toMatch(/\.list-appt \.list-appt-fim \{[^}]*flex-direction: column;[^}]*max-width: 108px;/);
    expect(cs).toMatch(/\.list-appt-fim \.badge \{\s*white-space: normal;/);
    expect(cs).toMatch(/\.appt:not\(\.cs\) \{\s*padding-right: 44px;/);
    expect(cs).toMatch(/\.week-day \.cs\[data-tamanho="semana"\] \.cs-retrato \{[^}]*grid-column: 1 \/ -1;[^}]*grid-row: 2;/);
    expect(app).toMatch(/\.week-day \.appt \{\s*position: relative;/);
  });
});

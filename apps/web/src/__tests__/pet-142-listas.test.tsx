import type { Appointment, AppointmentStatus, ServiceLine } from "@petsystem/contracts";
import { cleanup, render, waitFor } from "@testing-library/react";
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
    service: { id: `s${id}`, name: "Diária", serviceLine: line, occupiesSlot: false },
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

  it("o retrato é o mesmo do quadro: o mesmo id gera o mesmo desenho", async () => {
    const { container } = render(<AgendaBoard />);
    await waitFor(() => expect(container.querySelectorAll(".col .appt").length).toBe(3));
    const a = container.querySelectorAll('.col svg.pet-portrait[aria-label="Retrato de Thor"]')[0]!.innerHTML;
    const b = container.querySelectorAll('.day-list svg.pet-portrait[aria-label="Retrato de Thor"]')[0]!.innerHTML;
    expect(a).toBe(b);
  });
});

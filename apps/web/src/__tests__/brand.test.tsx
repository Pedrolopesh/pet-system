import { brandTones, DEFAULT_BRAND_COLOR, type Shop } from "@petsystem/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const brandColor = vi.fn((c: unknown) => Promise.resolve(c));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  brandApi: { upload: vi.fn(), remove: vi.fn(), color: (c: unknown) => brandColor(c) },
}));

import { BrandSettingsCard, ColorWheel } from "@/components/app/BrandSettingsCard";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { brandVars, checkBrandFile, hexToHsv, hsvToHex, wheelPoint } from "@/lib/brand";
import { ToastProvider } from "@/lib/toast";

const root = () => document.documentElement.style;
afterEach(cleanup);

const shop = (brand: Partial<Pick<Shop, "logoUrl" | "coverUrl" | "brandColor" | "brandBarColor" | "brandAccentColor" | "businessTypes">> = {}): Shop => ({
  id: "s1",
  name: "Creche Patinhas",
  isDemo: false,
  businessTypes: ["petshop"],
  plan: "teste",
  trialEndsAt: null,
  opensAt: "08:00",
  closesAt: "19:00",
  slug: "patinhas",
  bookingEnabled: true,
  bookingNoticeHours: 2,
  cancelNoticeHours: 4,
  bookingWindowDays: 30,
  transportPickupStart: "07:00",
  transportPickupEnd: "08:00",
  transportReturnStart: "15:00",
  transportReturnEnd: "17:00",
  transportMinutesPerStop: 8,
  transportWarnStops: 2,
  transportLateMinutes: 15,
  transportOrderRoles: ["dono", "gerente", "motorista"],
  transportEmailWithoutPush: true,
  transportGoEarly: true,
  logoUrl: null,
  coverUrl: null,
  brandColor: null,
  brandBarColor: null,
  brandAccentColor: null,
  ...brand,
});

describe("tema da marca", () => {
  it("sem cor configurada não mexe em nada (vale o Design A do CSS)", () => {
    expect(brandVars(null)).toBeNull();
    render(<PortalFrame slug="patinhas" shop={shop()}>conteúdo</PortalFrame>);
    expect(root().getPropertyValue("--brand")).toBe("");
  });

  it("uma cor válida troca --brand e os 4 tons calculados, e sai ao desmontar", () => {
    const t = brandTones("#047857");
    const { unmount } = render(<PortalFrame slug="patinhas" shop={shop({ brandColor: "#047857" })}>x</PortalFrame>);
    expect(root().getPropertyValue("--brand")).toBe("#047857");
    expect(root().getPropertyValue("--brand-deep")).toBe(t.deep);
    expect(root().getPropertyValue("--brand-ink")).toBe(t.ink);
    expect(root().getPropertyValue("--brand-soft")).toBe(t.soft);
    expect(root().getPropertyValue("--brand-mist")).toBe(t.mist);
    unmount();
    expect(root().getPropertyValue("--brand")).toBe("");
  });
});

describe("portal do tutor", () => {
  it("sem marca: pata no topo, sem capa e com o rodapé do Pet System", () => {
    const { container } = render(<PortalFrame slug="patinhas" shop={shop()}>x</PortalFrame>);
    expect(container.querySelector(".portal-mark")).not.toBeNull();
    expect(container.querySelector(".portal-logo")).toBeNull();
    expect(container.querySelector(".portal-cover")).toBeNull();
    expect(container.querySelector(".portal-foot")!.textContent).toContain("Agendamento online por");
  });

  it("com marca: logo e capa da loja no topo, rodapé do Pet System continua", () => {
    const { container } = render(
      <PortalFrame slug="patinhas" shop={shop({ logoUrl: "https://img.exemplo.com/l.webp", coverUrl: "https://img.exemplo.com/c.webp" })}>x</PortalFrame>,
    );
    expect(container.querySelector<HTMLImageElement>(".portal-logo")!.src).toBe("https://img.exemplo.com/l.webp");
    expect(container.querySelector<HTMLImageElement>(".portal-cover img")!.src).toBe("https://img.exemplo.com/c.webp");
    expect(container.querySelector(".portal-mark")).toBeNull();
    expect(container.querySelector(".portal-foot")).not.toBeNull();
  });
});

describe("seção Marca", () => {
  beforeEach(() => brandColor.mockClear());
  const renderCard = (s = shop()) =>
    render(
      <ToastProvider>
        <BrandSettingsCard shop={s} canEdit onSaved={() => undefined} />
      </ToastProvider>,
    );
  const tone = (key: string) => screen.getByTestId(`tom-${key}`).querySelector("code")!.textContent;

  it("mostra 10 cores prontas e o seletor em círculo", () => {
    renderCard();
    expect(screen.getAllByRole("radio")).toHaveLength(10);
    expect(screen.getByRole("slider", { name: /círculo/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Petróleo Pet System" }).getAttribute("aria-checked")).toBe("true");
  });

  it("ao escolher uma cor, a prévia mostra os 4 tons calculados antes de salvar", () => {
    renderCard();
    fireEvent.click(screen.getByRole("radio", { name: "Verde" }));
    const t = brandTones("#047857");
    expect(tone("deep")).toBe(t.deep);
    expect(tone("ink")).toBe(t.ink);
    expect(tone("soft")).toBe(t.soft);
    expect(tone("mist")).toBe(t.mist);
    expect(brandColor).not.toHaveBeenCalled();
  });

  it("cor sem contraste com o branco (#ffff00) não deixa salvar", () => {
    renderCard();
    fireEvent.change(screen.getByLabelText("Código da cor"), { target: { value: "#ffff00" } });
    expect(screen.getByRole("alert").textContent).toMatch(/clara demais/);
    expect((screen.getByRole("button", { name: "Salvar cores" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("salva a cor escolhida e volta ao padrão com null", async () => {
    renderCard(shop({ brandColor: "#2563eb" }));
    fireEvent.click(screen.getByRole("radio", { name: "Vermelho" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Salvar cores" })));
    expect(brandColor).toHaveBeenLastCalledWith({ brandColor: "#be123c", brandBarColor: null, brandAccentColor: null });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Voltar ao padrão" })));
    expect(brandColor).toHaveBeenLastCalledWith({ brandColor: null, brandBarColor: null, brandAccentColor: null });
  });

  it("mostra a prévia do logo e da capa atuais e permite remover", () => {
    renderCard(shop({ logoUrl: "https://img.exemplo.com/l.webp", coverUrl: "https://img.exemplo.com/c.webp" }));
    expect(screen.getByAltText("Prévia: logo").getAttribute("src")).toBe("https://img.exemplo.com/l.webp");
    expect(screen.getByAltText("Prévia: foto de capa").getAttribute("src")).toBe("https://img.exemplo.com/c.webp");
    expect(screen.getAllByRole("button", { name: /Remover/ })).toHaveLength(2);
  });

  it("recusa SVG, GIF e arquivo de 31 MB antes de enviar", () => {
    renderCard();
    const input = screen.getByLabelText("Escolher logo");
    fireEvent.change(input, { target: { files: [new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" })] } });
    expect(screen.getByRole("alert").textContent).toMatch(/JPG, PNG ou WebP/);
    expect(checkBrandFile(new File(["x"], "a.gif", { type: "image/gif" }))).toMatch(/JPG, PNG ou WebP/);
    const big = new File(["x"], "a.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 31 * 1024 * 1024 });
    expect(checkBrandFile(big)).toMatch(/30 MB/);
    expect(checkBrandFile(new File(["x"], "a.png", { type: "image/png" }))).toBeNull();
  });
});

describe("seletor em círculo", () => {
  it("converte entre HSV e #RRGGBB", () => {
    expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("#ff0000");
    expect(hsvToHex({ h: 120, s: 1, v: 0.5 })).toBe("#008000");
    expect(hsvToHex(hexToHsv(DEFAULT_BRAND_COLOR))).toBe(DEFAULT_BRAND_COLOR);
  });

  it("o topo do círculo é o vermelho e a borda é a cor mais intensa", () => {
    expect(wheelPoint(0, -1)).toEqual({ h: 0, s: 1 });
    expect(wheelPoint(1, 0).h).toBeCloseTo(90);
    expect(wheelPoint(0, 0).s).toBe(0);
  });

  it("muda a cor pelo teclado", () => {
    const onChange = vi.fn();
    render(<ColorWheel value={{ h: 100, s: 0.5, v: 0.6 }} onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith({ h: 105, s: 0.5, v: 0.6 });
  });
});

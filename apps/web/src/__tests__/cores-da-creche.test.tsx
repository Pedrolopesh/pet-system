import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Shop } from "@petsystem/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const salvar = vi.fn((c: unknown) => Promise.resolve(c));
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  brandApi: { upload: vi.fn(), remove: vi.fn(), color: (c: unknown) => salvar(c) },
}));

import { BrandSettingsCard } from "@/components/app/BrandSettingsCard";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { contrast, onPrimary } from "@/lib/theme";
import { ToastProvider } from "@/lib/toast";

afterEach(cleanup);
const root = () => document.documentElement.style;

const shop = (brand: Partial<Shop> = {}): Shop => ({
  id: "s1",
  name: "Creche Exemplo",
  isDemo: false,
  businessTypes: ["creche"],
  plan: "teste",
  trialEndsAt: null,
  opensAt: "08:00",
  closesAt: "19:00",
  slug: "exemplo",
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

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};
const bg = (id: string) => screen.getByTestId(id).style.background;

describe("três cores da creche (PET-128)", () => {
  beforeEach(() => salvar.mockClear());
  const renderCard = (s = shop()) =>
    render(
      <ToastProvider>
        <BrandSettingsCard shop={s} canEdit onSaved={() => undefined} />
      </ToastProvider>,
    );
  const escolherTodas = () => {
    fireEvent.click(screen.getByRole("button", { name: /Barra/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Anil" }));
    fireEvent.click(screen.getByRole("button", { name: /Ação/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Verde" }));
    fireEvent.click(screen.getByRole("button", { name: /Destaque/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Laranja" }));
  };

  it("a prévia mostra barra, ação e destaque antes de salvar", () => {
    renderCard();
    escolherTodas();
    expect(bg("previa-barra")).toBe(rgb("#4f46e5"));
    expect(bg("previa-acao")).toBe(rgb("#047857"));
    expect(bg("previa-destaque")).toBe(rgb("#c2410c"));
    expect(salvar).not.toHaveBeenCalled();
  });

  it("salva as três cores de uma vez", async () => {
    renderCard();
    escolherTodas();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Salvar cores" })));
    expect(salvar).toHaveBeenLastCalledWith({ brandColor: "#047857", brandBarColor: "#4f46e5", brandAccentColor: "#c2410c" });
  });

  it("quem só tem a cor principal vê as três nascendo dela", () => {
    renderCard(shop({ brandColor: "#047857" }));
    expect(bg("previa-barra")).toBe(rgb("#047857"));
    expect(bg("previa-acao")).toBe(rgb("#047857"));
    expect(bg("previa-destaque")).toBe(rgb("#047857"));
  });

  it("loja sem configuração mostra o padrão e não salva sem mudar", () => {
    renderCard();
    expect(bg("previa-barra")).toBe(rgb("#17313b"));
    expect(bg("previa-acao")).toBe(rgb("#0b6570"));
    expect((screen.getByRole("button", { name: "Salvar cores" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Voltar ao padrão" })).toBeNull();
  });

  it("barra sem contraste com nenhum texto é avisada e bloqueia o salvamento", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Barra/ }));
    fireEvent.change(screen.getByLabelText("Código da cor"), { target: { value: "#787878" } });
    expect(screen.getByRole("alert").textContent).toMatch(/barra.*clara demais/);
    expect((screen.getByRole("button", { name: "Salvar cores" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("barra clara passa com texto escuro e o texto da prévia mantém 4,5:1", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Barra/ }));
    fireEvent.change(screen.getByLabelText("Código da cor"), { target: { value: "#fde68a" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(contrast("#fde68a", onPrimary("#fde68a"))).toBeGreaterThanOrEqual(4.5);
    expect(screen.getByTestId("previa-barra").style.color).toBe("rgb(17, 17, 17)");
  });

  it("a prévia avisa que estados não mudam", () => {
    renderCard();
    expect(screen.getByText(/Estados \(sucesso, atenção, erro\)/)).toBeTruthy();
  });

  it("voltar ao padrão limpa as três", async () => {
    renderCard(shop({ brandColor: "#047857", brandBarColor: "#4f46e5" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Voltar ao padrão" })));
    expect(salvar).toHaveBeenLastCalledWith({ brandColor: null, brandBarColor: null, brandAccentColor: null });
  });
});

describe("texto sobre a barra clara (revisão do PET-128)", () => {
  const css = (n: string) => readFileSync(join(process.cwd(), "src/styles", n), "utf8");
  const blocos = (n: string) => [...css(n).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), corpo: m[2]! }));

  it("nenhuma regra com fundo --barra ou --theme-dark deixa texto branco fixo por cima", () => {
    for (const arq of ["app.css", "design.css", "components.css", "creche.css", "planta.css"]) {
      for (const { sel, corpo } of blocos(arq)) {
        if (!/background:\s*var\(--(barra|theme-dark)\b/.test(corpo)) continue;
        expect(corpo, `${arq}: ${sel}`).not.toMatch(/(^|[;\s])color:\s*(#fff\b|#ffffff|rgba?\(255,\s*255,\s*255)/);
      }
    }
  });

  it("subtítulo do topo do portal e botão quieto no hover usam --on-barra", () => {
    expect(css("app.css")).toMatch(/\.portal-name small \{[^}]*color: color-mix\(in srgb, var\(--on-barra/);
    expect(css("design.css")).toMatch(
      /\.portal\.creche \.portal-bar \.btn\.quiet:hover \{[^}]*background: color-mix\(in srgb, var\(--on-barra\) 12%, transparent\);[^}]*color: var\(--on-barra\)/,
    );
  });

  it("aba ativa do calendário e dos serviços usa --on-barra", () => {
    expect(css("creche.css")).toMatch(/\.cal-layers button\.on \{[^}]*color: var\(--on-barra/);
  });

  it("pet shop com só a barra salva troca barra e texto, e deixa o resto no padrão", () => {
    const { unmount } = render(<PortalFrame slug="p" shop={shop({ businessTypes: ["petshop"], brandBarColor: "#fde68a" })}>x</PortalFrame>);
    expect(root().getPropertyValue("--barra")).toBe("#fde68a");
    expect(root().getPropertyValue("--on-barra")).toBe("#111111");
    expect(root().getPropertyValue("--brand")).toBe("");
    expect(root().getPropertyValue("--destaque")).toBe("");
    unmount();
    expect(root().getPropertyValue("--barra")).toBe("");
  });

  it("pet shop com só o destaque salvo troca destaque e texto", () => {
    const { unmount } = render(<PortalFrame slug="p" shop={shop({ businessTypes: ["petshop"], brandAccentColor: "#e8c547" })}>x</PortalFrame>);
    expect(root().getPropertyValue("--destaque")).toBe("#e8c547");
    expect(root().getPropertyValue("--on-destaque")).toBe("#111111");
    expect(root().getPropertyValue("--barra")).toBe("");
    unmount();
  });
});

describe("cores no portal do tutor e na entrada da loja", () => {
  it("as três variáveis vêm das três cores; estados e serviços não mudam", () => {
    const { unmount } = render(
      <PortalFrame slug="p" shop={shop({ brandColor: "#047857", brandBarColor: "#4f46e5", brandAccentColor: "#c2410c" })}>x</PortalFrame>,
    );
    expect(root().getPropertyValue("--barra")).toBe("#4f46e5");
    expect(root().getPropertyValue("--acao")).toBe("#047857");
    expect(root().getPropertyValue("--destaque")).toBe("#c2410c");
    expect(root().getPropertyValue("--ok")).toBe("#23633e");
    expect(root().getPropertyValue("--svc-hotel")).toBe("#43378c");
    unmount();
    expect(root().getPropertyValue("--barra")).toBe("");
  });

  it("loja com só a cor principal mantém as três iguais a ela", () => {
    const { unmount } = render(<PortalFrame slug="p" shop={shop({ brandColor: "#047857" })}>x</PortalFrame>);
    expect(root().getPropertyValue("--barra")).toBe("#047857");
    expect(root().getPropertyValue("--destaque")).toBe("#047857");
    unmount();
  });

  it("loja sem cores fica no padrão do desenho", () => {
    const { unmount } = render(<PortalFrame slug="p" shop={shop()}>x</PortalFrame>);
    expect(root().getPropertyValue("--barra")).toBe("#17313b");
    expect(root().getPropertyValue("--acao")).toBe("#0b6570");
    unmount();
  });

  it("o texto sobre barra, ação e destaque mantém 4,5:1 em cores claras e escuras", () => {
    for (const c of ["#fde68a", "#17313b", "#047857", "#e8c547"]) {
      const { unmount } = render(
        <PortalFrame slug="p" shop={shop({ brandColor: "#047857", brandBarColor: c, brandAccentColor: c })}>x</PortalFrame>,
      );
      expect(contrast(root().getPropertyValue("--barra"), root().getPropertyValue("--on-barra")), c).toBeGreaterThanOrEqual(4.5);
      expect(contrast(root().getPropertyValue("--destaque"), root().getPropertyValue("--on-destaque")), c).toBeGreaterThanOrEqual(4.5);
      unmount();
    }
  });
});

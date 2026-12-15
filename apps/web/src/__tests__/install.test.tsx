import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InstallApp } from "@/components/portal/InstallApp";

let standalone = false;

// jsdom não tem matchMedia: stub controlado por teste.
beforeEach(() => {
  window.matchMedia = (q: string) => ({ matches: standalone && q.includes("display-mode: standalone") } as MediaQueryList);
});
afterEach(() => {
  standalone = false;
  cleanup();
});

describe("InstallApp", () => {
  it("mostra o botão de instalar para quem ainda não instalou", () => {
    render(<InstallApp />);
    expect(screen.getByRole("button", { name: "Instalar aplicativo" })).toBeTruthy();
  });

  it("some depois que o app já está instalado (standalone)", () => {
    standalone = true;
    render(<InstallApp />);
    expect(screen.queryByRole("button", { name: "Instalar aplicativo" })).toBeNull();
  });
});
